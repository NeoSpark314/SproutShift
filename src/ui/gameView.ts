import { AudioSynth } from '../audio/synth.ts';
import { GameSession } from '../engine/session.ts';
import { Direction, LevelDef, MoveEvent, posEq } from '../engine/types.ts';
import { attachKeyboardControls } from '../input/keyboard.ts';
import { attachSwipeControls } from '../input/touch.ts';
import { getPackForLevel, getWorldInfo, WorldPack } from '../levels/index.ts';
import { GameRenderer } from '../render/renderer.ts';
import { PLAYER_PALETTES } from '../render/themes.ts';
import {
  loadProgress,
  recordLevelClear,
  SaveData,
  saveProgress,
  setWorldResumeLevel,
} from '../storage/progress.ts';

export interface GameViewCallbacks {
  onOpenMenu: () => void;
}

export class GameView {
  private root: HTMLElement;
  private callbacks: GameViewCallbacks;
  private saveData: SaveData;
  private audio: AudioSynth;

  private currentPack!: WorldPack;
  private currentIndex = 0;
  private customLevel: LevelDef | null = null;
  private session!: GameSession;

  private canvas!: HTMLCanvasElement;
  private renderer!: GameRenderer;
  private rafId: number | null = null;
  private advanceTimer: number | null = null;
  private transitioning = false;

  // Minimal DOM refs
  private levelLabelEl!: HTMLElement;
  private undoBtn!: HTMLButtonElement;
  private restartBtn!: HTMLButtonElement;
  private switchBtn!: HTMLButtonElement;
  private soundBtn!: HTMLButtonElement;
  private stageWrapEl!: HTMLElement;

  private cleanups: Array<() => void> = [];

  constructor(
    root: HTMLElement,
    callbacks: GameViewCallbacks,
    initialLevel: LevelDef,
    isCustom = false,
  ) {
    this.root = root;
    this.callbacks = callbacks;
    this.saveData = loadProgress();
    this.audio = new AudioSynth(this.saveData.muted);

    this.buildDom();
    this.renderer = new GameRenderer(this.canvas);
    this.loadLevel(initialLevel, isCustom);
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
          <button class="hud-btn" data-ref="menuBtn" title="Menu" aria-label="Main Menu">☰</button>
          <div class="hud-label" data-ref="levelLabel"></div>
          <button class="hud-btn" data-ref="soundBtn" title="Toggle Sound" aria-label="Toggle Sound"></button>
        </header>

        <footer class="hud-bottom">
          <button class="hud-pill" data-ref="undoBtn" title="Undo (Z)" aria-label="Undo">↶</button>
          <button class="hud-pill" data-ref="restartBtn" title="Reset (R)" aria-label="Reset">↺</button>
          <button class="hud-pill hud-pill-switch" data-ref="switchBtn" title="Switch Sprout (Tab)" hidden></button>
        </footer>
      </div>
    `;

    const q = <T extends HTMLElement>(ref: string): T =>
      this.root.querySelector(`[data-ref="${ref}"]`) as T;

    this.stageWrapEl = q('stageWrap');
    this.canvas = q<HTMLCanvasElement>('canvas');
    this.levelLabelEl = q('levelLabel');
    this.undoBtn = q<HTMLButtonElement>('undoBtn');
    this.restartBtn = q<HTMLButtonElement>('restartBtn');
    this.switchBtn = q<HTMLButtonElement>('switchBtn');
    this.soundBtn = q<HTMLButtonElement>('soundBtn');

    q<HTMLButtonElement>('menuBtn').addEventListener('click', () => {
      this.clearAdvanceTimer();
      this.callbacks.onOpenMenu();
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
    const isPlayable = (): boolean => !this.transitioning;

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
        this.clearAdvanceTimer();
        this.callbacks.onOpenMenu();
      }
    };
    window.addEventListener('keydown', onKeyEsc);
    this.cleanups.push(() => window.removeEventListener('keydown', onKeyEsc));

    const onResize = (): void => this.renderer.resize();
    window.addEventListener('resize', onResize);
    this.cleanups.push(() => window.removeEventListener('resize', onResize));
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

  loadLevel(level: LevelDef, isCustom = false): void {
    this.clearAdvanceTimer();
    this.customLevel = isCustom ? level : null;
    if (!isCustom) {
      this.currentPack = getPackForLevel(level);
      const idx = this.currentPack.levels.findIndex((l) => l.id === level.id);
      this.currentIndex = idx >= 0 ? idx : 0;
      this.saveData = setWorldResumeLevel(this.saveData, this.currentPack.id, level.id);
    }

    this.session = new GameSession(level);
    const worldInfo = getWorldInfo(level.world);
    this.renderer.setTheme(worldInfo.themeId);
    this.renderer.clearAnimations();
    this.updateHud();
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
    this.playEventSounds(res.events);
    this.updateHud();

    if (res.state.status === 'won' && prevState.status !== 'won') {
      this.onLevelCleared(res.state.moves);
    }
  }

  private onLevelCleared(moves: number): void {
    this.transitioning = true;

    const nextCandidate = !this.customLevel
      ? this.currentPack.levels[this.currentIndex + 1]
      : undefined;
    const hasNext = Boolean(nextCandidate);

    if (!this.customLevel) {
      this.saveData = recordLevelClear(this.saveData, this.session.level.id, moves);
      if (hasNext && nextCandidate) {
        this.saveData = setWorldResumeLevel(
          this.saveData,
          this.currentPack.id,
          nextCandidate.id,
        );
      }
    }

    // Seamless auto-advance within the active World, then return cleanly to Main Menu
    this.advanceTimer = window.setTimeout(() => {
      this.stageWrapEl.classList.add('stage-fade-out');
      this.advanceTimer = window.setTimeout(() => {
        if (hasNext && nextCandidate) {
          this.loadLevel(nextCandidate, false);
        } else {
          this.callbacks.onOpenMenu();
        }
      }, 220);
    }, 520);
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

  private playEventSounds(events: readonly MoveEvent[]): void {
    for (const ev of events) {
      if (ev.type === 'level_won') {
        this.audio.playWin();
        return;
      }
    }
    const rotateCount = events.filter((e) => e.type === 'turnstile_rotate').length;
    let playedPrimary = false;
    for (const ev of events) {
      if (ev.type === 'player_exit') {
        this.audio.playExit();
        playedPrimary = true;
      } else if (ev.type === 'block_drop') {
        this.audio.playDrop();
        playedPrimary = true;
      } else if (ev.type === 'turnstile_rotate' && !playedPrimary) {
        if (rotateCount > 1) this.audio.playLinkedRotate();
        else this.audio.playRotate();
        playedPrimary = true;
      } else if (ev.type === 'block_push' && !playedPrimary) {
        this.audio.playPush();
        playedPrimary = true;
      } else if (ev.type === 'player_bump') {
        this.audio.playBump();
        playedPrimary = true;
      }
    }
    const hasGlide = events.some(
      (e) =>
        (e.type === 'player_move' || e.type === 'block_push') &&
        Boolean(e.glidedTiles && e.glidedTiles.length > 0),
    );
    if (!playedPrimary && hasGlide) {
      this.audio.playGlide();
    } else if (!playedPrimary && events.some((e) => e.type === 'player_move')) {
      this.audio.playStep();
    }
  }

  private updateHud(): void {
    const level = this.session.level;
    const state = this.session.state;

    if (this.customLevel) {
      this.levelLabelEl.textContent = level.name;
    } else {
      const pos = this.currentIndex + 1;
      this.levelLabelEl.textContent = `${pos}/${this.currentPack.levels.length} · ${level.name}`;
    }

    this.soundBtn.textContent = this.audio.isMuted ? '🔇' : '🔊';
    this.undoBtn.disabled = !this.session.canUndo;
    this.restartBtn.disabled = state.moves === 0 && !this.session.canUndo;

    const remainingPlayers = state.players.filter((p) => !p.exited);
    if (remainingPlayers.length > 1) {
      const active = state.players[state.activePlayerIndex];
      const pal = PLAYER_PALETTES[(active.id - 1) % PLAYER_PALETTES.length];
      this.switchBtn.hidden = false;
      this.switchBtn.innerHTML = `<span class="sprout-swatch" style="background:${pal.body}"></span> ${pal.name}`;
    } else {
      this.switchBtn.hidden = true;
    }
  }
}
