import { AudioSynth } from '../audio/synth.ts';
import { computeStars, summarizeWorldStars } from '../engine/scoring.ts';
import { GameSession } from '../engine/session.ts';
import { Direction, LevelDef, posEq } from '../engine/types.ts';
import { attachKeyboardControls } from '../input/keyboard.ts';
import { attachSwipeControls } from '../input/touch.ts';
import { getPackForLevel, getWorldInfo, WorldPack } from '../levels/index.ts';
import { WORLD_BOX_ASSETS } from '../render/assets.ts';
import { GameRenderer } from '../render/renderer.ts';
import { PLAYER_PALETTES } from '../render/themes.ts';
import {
  computeLevelHash,
  getLevelProgress,
  loadProgress,
  recordLevelClear,
  SaveData,
  saveProgress,
  setWorldResumeLevel,
} from '../storage/progress.ts';
import { isFullscreenActive, isFullscreenSupported, toggleFullscreen } from './fullscreen.ts';
import { ICONS, starRowHtml, starSvg } from './icons.ts';

export interface GameViewCallbacks {
  onOpenMenu: (activePackId?: string) => void;
}

export class GameView {
  private root: HTMLElement;
  private callbacks: GameViewCallbacks;
  private saveData: SaveData;
  private audio: AudioSynth;

  private currentPack!: WorldPack;
  private currentIndex = 0;
  private customLevel: LevelDef | null = null;
  private isReplayMode = false;
  private pickerOpen = false;
  private session!: GameSession;

  private canvas!: HTMLCanvasElement;
  private renderer!: GameRenderer;
  private rafId: number | null = null;
  private advanceTimer: number | null = null;
  private transitioning = false;

  // Clutter-free tactile HUD refs
  private levelLabelEl!: HTMLButtonElement;
  private undoBtn!: HTMLButtonElement;
  private restartBtn!: HTMLButtonElement;
  private switchBtn!: HTMLButtonElement;
  private skipBtn!: HTMLButtonElement;
  private fullscreenBtn!: HTMLButtonElement | null;
  private soundBtn!: HTMLButtonElement;
  private stageWrapEl!: HTMLElement;
  private pickerHostEl!: HTMLElement;

  private cleanups: Array<() => void> = [];

  constructor(
    root: HTMLElement,
    audio: AudioSynth,
    callbacks: GameViewCallbacks,
    initialLevel: LevelDef,
    isCustom = false,
    fromPicker = false,
  ) {
    this.root = root;
    this.audio = audio;
    this.callbacks = callbacks;
    this.saveData = loadProgress();
    this.audio.setMuted(this.saveData.muted);

    this.buildDom();
    this.renderer = new GameRenderer(this.canvas);
    this.loadLevel(initialLevel, isCustom, fromPicker);
    this.attachInputs();
    this.startLoop();
  }

  private buildDom(): void {
    this.root.innerHTML = `
      <div class="play-shell">
        <div class="stage-wrap" data-ref="stageWrap">
          <canvas class="game-canvas" data-ref="canvas"></canvas>
        </div>

        <header class="hud-top">
          <button class="wood-btn wood-btn-round" data-ref="menuBtn" title="Menu" aria-label="Main Menu">${ICONS.menu}</button>
          <button class="wood-plaque wood-plaque-btn" data-ref="levelLabel" title="Choose Stage"></button>
          <div class="hud-top-actions">
            ${
              isFullscreenSupported()
                ? `<button class="wood-btn wood-btn-round" data-ref="fullscreenBtn" title="Fullscreen" aria-label="Fullscreen"></button>`
                : ''
            }
            <button class="wood-btn wood-btn-round" data-ref="soundBtn" title="Toggle Sound" aria-label="Toggle Sound"></button>
          </div>
        </header>

        <footer class="hud-bottom">
          <button class="wood-pill" data-ref="undoBtn" title="Undo (Z)" aria-label="Undo">${ICONS.undo}</button>
          <button class="wood-pill" data-ref="restartBtn" title="Reset (R)" aria-label="Reset">${ICONS.reset}</button>
          <button class="wood-pill wood-pill-switch" data-ref="switchBtn" title="Switch Sprout (Tab)" hidden></button>
          <button class="wood-pill wood-pill-skip" data-ref="skipBtn" title="Already cleared — skip to next stage" aria-label="Skip to next stage" hidden>${ICONS.skipNext}</button>
        </footer>

        <div data-ref="pickerHost"></div>
      </div>
    `;

    const q = <T extends HTMLElement>(ref: string): T =>
      this.root.querySelector(`[data-ref="${ref}"]`) as T;

    this.stageWrapEl = q('stageWrap');
    this.canvas = q<HTMLCanvasElement>('canvas');
    this.levelLabelEl = q<HTMLButtonElement>('levelLabel');
    this.undoBtn = q<HTMLButtonElement>('undoBtn');
    this.restartBtn = q<HTMLButtonElement>('restartBtn');
    this.switchBtn = q<HTMLButtonElement>('switchBtn');
    this.skipBtn = q<HTMLButtonElement>('skipBtn');
    this.fullscreenBtn = this.root.querySelector<HTMLButtonElement>('[data-ref="fullscreenBtn"]');
    this.soundBtn = q<HTMLButtonElement>('soundBtn');
    this.pickerHostEl = q('pickerHost');

    this.fullscreenBtn?.addEventListener('click', () => {
      toggleFullscreen();
    });

    q<HTMLButtonElement>('menuBtn').addEventListener('click', () => {
      this.clearAdvanceTimer();
      this.callbacks.onOpenMenu(this.customLevel ? undefined : this.currentPack.id);
    });

    this.levelLabelEl.addEventListener('click', () => {
      if (this.customLevel || this.transitioning) return;
      this.audio.playSwitch();
      this.openStagePicker();
    });

    this.skipBtn.addEventListener('click', () => {
      if (this.transitioning) return;
      this.audio.playSwitch();
      this.stepLevel(1);
    });

    this.soundBtn.addEventListener('click', () => {
      const muted = this.audio.toggleMute();
      this.saveData.muted = muted;
      saveProgress(this.saveData);
      this.updateHud();
      if (!muted) this.audio.playSwitch();
    });

    // Hold-to-rapid-undo on mobile/desktop Undo button
    let undoHoldDelay: number | null = null;
    let undoHoldInterval: number | null = null;
    let didHoldFire = false;
    const stopUndoHold = (): void => {
      if (undoHoldDelay !== null) {
        window.clearTimeout(undoHoldDelay);
        undoHoldDelay = null;
      }
      if (undoHoldInterval !== null) {
        window.clearInterval(undoHoldInterval);
        undoHoldInterval = null;
      }
    };
    this.undoBtn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      didHoldFire = false;
      this.handleUndo();
      undoHoldDelay = window.setTimeout(() => {
        didHoldFire = true;
        undoHoldInterval = window.setInterval(() => this.handleUndo(), 110);
      }, 300);
    });
    this.undoBtn.addEventListener('pointerup', stopUndoHold);
    this.undoBtn.addEventListener('pointerleave', stopUndoHold);
    this.undoBtn.addEventListener('pointercancel', stopUndoHold);
    this.undoBtn.addEventListener('click', (e) => {
      if (e.detail > 0 || didHoldFire) e.preventDefault();
      else this.handleUndo();
    });

    this.restartBtn.addEventListener('click', () => this.handleRestart());
    this.switchBtn.addEventListener('click', () => this.handleSwitch());
  }

  private attachInputs(): void {
    const isPlayable = (): boolean => !this.transitioning && !this.pickerOpen;

    this.cleanups.push(
      attachKeyboardControls({
        isEnabled: isPlayable,
        onMove: (dir) => this.handleMove(dir),
        onUndo: () => this.handleUndo(),
        onRestart: () => this.handleRestart(),
        onSwitch: () => this.handleSwitch(),
        onNextLevel: () => this.stepLevel(1),
        onPrevLevel: () => this.stepLevel(-1),
      }),
    );

    this.cleanups.push(
      attachSwipeControls(this.canvas, {
        isEnabled: isPlayable,
        getTileSize: () => this.renderer.getMetrics().tileSize,
        onMove: (dir) => this.handleMove(dir),
        onTap: (cx, cy) => this.handleBoardTap(cx, cy),
      }),
    );

    const onKeyEsc = (e: KeyboardEvent): void => {
      if (e.code === 'Escape') {
        if (this.pickerOpen) {
          this.closeStagePicker();
          return;
        }
        this.clearAdvanceTimer();
        this.callbacks.onOpenMenu(this.customLevel ? undefined : this.currentPack.id);
      }
    };
    window.addEventListener('keydown', onKeyEsc);
    this.cleanups.push(() => window.removeEventListener('keydown', onKeyEsc));

    const onResize = (): void => this.renderer.resize();
    window.addEventListener('resize', onResize);
    this.cleanups.push(() => window.removeEventListener('resize', onResize));

    const onFullscreenChange = (): void => {
      this.updateHud();
      this.renderer.resize();
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    this.cleanups.push(() => document.removeEventListener('fullscreenchange', onFullscreenChange));
  }

  private startLoop(): void {
    this.renderer.resize();
    const tick = (): void => {
      this.renderer.resize();
      this.renderer.render(this.session.state);
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private clearAdvanceTimer(): void {
    if (this.advanceTimer !== null) {
      window.clearTimeout(this.advanceTimer);
      this.advanceTimer = null;
    }
    this.transitioning = false;
    this.stageWrapEl.classList.remove('stage-fade-out');
  }

  destroy(): void {
    this.clearAdvanceTimer();
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    for (const fn of this.cleanups) fn();
    this.cleanups.length = 0;
  }

  loadLevel(level: LevelDef, isCustom = false, fromPicker = false): void {
    this.clearAdvanceTimer();
    this.closeStagePicker();
    this.customLevel = isCustom ? level : null;
    const prevProg = !isCustom ? getLevelProgress(this.saveData, level) : undefined;
    // Show subtle move/par counter only when replaying an already-cleared stage from level selection
    this.isReplayMode = Boolean(!isCustom && fromPicker && prevProg?.completed);
    if (!isCustom) {
      this.currentPack = getPackForLevel(level);
      const idx = this.currentPack.levels.findIndex((l) => l.id === level.id);
      this.currentIndex = idx >= 0 ? idx : 0;
      this.saveData = setWorldResumeLevel(this.saveData, this.currentPack.id, level);
    }

    this.session = new GameSession(level);
    const worldInfo = getWorldInfo(level.world);
    this.renderer.setTheme(worldInfo.themeId);
    this.renderer.clearAnimations();
    this.updateHud();
  }

  private openStagePicker(): void {
    if (this.customLevel) return;
    this.pickerOpen = true;
    const pack = this.currentPack;
    const summary = summarizeWorldStars(pack.levels, this.saveData.levels, computeLevelHash);
    const currentId = this.session.level.id;

    const tilesHtml = pack.levels
      .map((lvl, idx) => {
        const prog = getLevelProgress(this.saveData, lvl);
        const stars = prog?.completed ? computeStars(prog.bestMoves, lvl.par) : 0;
        const isCurrent = lvl.id === currentId;
        const parMeta = prog?.completed
          ? `${prog.bestMoves}${lvl.par !== undefined ? ` / ${lvl.par}` : ''}`
          : lvl.par !== undefined
            ? `Par ${lvl.par}`
            : '';

        return `
          <button class="stage-token ${prog?.completed ? 'done' : ''} ${isCurrent ? 'current' : ''}" data-level-id="${lvl.id}">
            <div class="stage-token-num">${idx + 1}</div>
            <div class="stage-token-stars">${starRowHtml(stars, 15)}</div>
            <div class="stage-token-name">${lvl.name}</div>
            <div class="stage-token-par">${parMeta}</div>
          </button>
        `;
      })
      .join('');

    this.pickerHostEl.innerHTML = `
      <div class="picker-backdrop" data-close-picker="backdrop">
        <div class="picker-tray" style="--world-accent:${pack.accent}">
          <div class="picker-header">
            <div class="picker-title-group">
              <img class="picker-thumb" src="${WORLD_BOX_ASSETS[pack.id] ?? ''}" alt="" />
              <div>
                <h2 class="picker-title">${pack.name}</h2>
                <div class="picker-sub">
                  ${starSvg(true, 14)}
                  <span>${summary.earnedStars} / ${summary.maxStars} · ${summary.cleared}/${summary.total} cleared</span>
                </div>
              </div>
            </div>
            <button class="wood-btn wood-btn-round" data-close-picker="btn" aria-label="Close">${ICONS.close}</button>
          </div>
          <div class="picker-grid-scroll">
            <div class="picker-grid">${tilesHtml}</div>
          </div>
        </div>
      </div>
    `;

    this.pickerHostEl.querySelector('[data-close-picker="btn"]')?.addEventListener('click', () => {
      this.closeStagePicker();
    });
    this.pickerHostEl
      .querySelector('[data-close-picker="backdrop"]')
      ?.addEventListener('click', (e) => {
        if (e.target === e.currentTarget) this.closeStagePicker();
      });
    this.pickerHostEl.querySelectorAll<HTMLButtonElement>('[data-level-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = pack.levels.find((l) => l.id === btn.dataset.levelId);
        if (found) {
          this.audio.playSwitch();
          this.loadLevel(found, false, true);
        }
      });
    });
  }

  private closeStagePicker(): void {
    this.pickerOpen = false;
    if (this.pickerHostEl) this.pickerHostEl.innerHTML = '';
  }

  private stepLevel(delta: number): void {
    if (this.customLevel) return;
    const nextIdx = this.currentIndex + delta;
    if (nextIdx < 0 || nextIdx >= this.currentPack.levels.length) return;
    this.loadLevel(this.currentPack.levels[nextIdx], false);
  }

  private handleMove(dir: Direction): void {
    if (this.transitioning) return;
    const prevState = this.session.state;
    const res = this.session.move(dir);
    this.renderer.triggerEvents(res.events, prevState);
    this.audio.playEvents(res.events);
    this.updateHud();

    if (res.state.status === 'won' && prevState.status !== 'won') {
      this.onLevelCleared(res.state.moves);
    }
  }

  private onLevelCleared(moves: number): void {
    this.transitioning = true;

    const earnedStars = computeStars(moves, this.session.level.par);
    this.renderer.triggerClearStars(earnedStars);

    const nextCandidate = !this.customLevel
      ? this.currentPack.levels[this.currentIndex + 1]
      : undefined;
    const hasNext = Boolean(nextCandidate);

    if (!this.customLevel) {
      this.saveData = recordLevelClear(this.saveData, this.session.level, moves);
      if (hasNext && nextCandidate) {
        this.saveData = setWorldResumeLevel(
          this.saveData,
          this.currentPack.id,
          nextCandidate,
        );
      }
    }

    // Brief non-blocking 1-3 star celebration before gliding smoothly to the next stage
    this.advanceTimer = window.setTimeout(() => {
      this.stageWrapEl.classList.add('stage-fade-out');
      this.advanceTimer = window.setTimeout(() => {
        if (hasNext && nextCandidate) {
          this.loadLevel(nextCandidate, false);
        } else {
          this.callbacks.onOpenMenu(this.customLevel ? undefined : this.currentPack.id);
        }
      }, 220);
    }, 820);
  }

  private handleSwitch(targetIndex?: number): void {
    if (this.transitioning) return;
    const res = this.session.switchCharacter(targetIndex);
    if (res.moved) {
      this.audio.playSwitch();
      this.updateHud();
    }
  }

  private handleBoardTap(clientX: number, clientY: number): void {
    if (this.transitioning) return;
    const gridPos = this.renderer.screenToGrid(clientX, clientY, this.session.state);
    if (!gridPos) return;
    const tappedIdx = this.session.state.players.findIndex(
      (p) => !p.exited && posEq(p.pos, gridPos),
    );
    if (tappedIdx >= 0 && tappedIdx !== this.session.state.activePlayerIndex) {
      this.handleSwitch(tappedIdx);
    }
  }

  private handleUndo(): void {
    if (this.transitioning) return;
    const prev = this.session.undo();
    if (!prev) return;
    this.renderer.clearAnimations();
    this.audio.playUndo();
    this.updateHud();
  }

  private handleRestart(): void {
    if (this.transitioning) return;
    if (!this.session.restart()) return;
    this.renderer.clearAnimations();
    this.audio.playUndo();
    this.updateHud();
  }

  private updateHud(): void {
    const level = this.session.level;
    const state = this.session.state;
    const prog = !this.customLevel ? getLevelProgress(this.saveData, level) : undefined;
    const alreadyCleared = Boolean(prog?.completed);
    const hasNext =
      !this.customLevel && this.currentIndex + 1 < this.currentPack.levels.length;

    if (this.customLevel) {
      this.levelLabelEl.textContent = level.name;
      this.levelLabelEl.disabled = true;
    } else {
      this.levelLabelEl.disabled = false;
      const pos = this.currentIndex + 1;
      const clearedBadge = alreadyCleared
        ? `<span class="plaque-cleared-mark" title="Cleared previously">${ICONS.check}</span>`
        : '';
      const replayPar =
        this.isReplayMode && level.par !== undefined
          ? `<span class="replay-par-chip" title="Moves / Par">${state.moves}/${level.par}</span>`
          : '';
      this.levelLabelEl.innerHTML = `${clearedBadge}<span class="plaque-title-text">${pos}/${this.currentPack.levels.length} · ${level.name}</span>${replayPar}`;
    }

    if (this.fullscreenBtn) {
      const fs = isFullscreenActive();
      this.fullscreenBtn.innerHTML = fs ? ICONS.fullscreenExit : ICONS.fullscreenEnter;
      this.fullscreenBtn.title = fs ? 'Exit Fullscreen' : 'Fullscreen';
      this.fullscreenBtn.setAttribute('aria-label', fs ? 'Exit Fullscreen' : 'Fullscreen');
    }

    this.soundBtn.innerHTML = this.audio.isMuted ? ICONS.soundOff : ICONS.soundOn;
    this.undoBtn.disabled = !this.session.canUndo;
    this.restartBtn.disabled = state.moves === 0 && !this.session.canUndo;
    this.skipBtn.hidden = !(alreadyCleared && hasNext);

    const remainingPlayers = state.players.filter((p) => !p.exited);
    if (remainingPlayers.length > 1) {
      const active = state.players[state.activePlayerIndex];
      const pal = PLAYER_PALETTES[(active.id - 1) % PLAYER_PALETTES.length];
      this.switchBtn.hidden = false;
      this.switchBtn.innerHTML = `<span class="sprout-swatch" style="background:${pal.body}"></span><span>${pal.name}</span>`;
    } else {
      this.switchBtn.hidden = true;
    }
  }
}
