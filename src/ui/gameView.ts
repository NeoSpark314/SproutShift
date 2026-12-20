import { AudioSynth } from '../audio/synth.ts';
import { GameSession } from '../engine/session.ts';
import { Direction, LevelDef, MoveEvent, posEq } from '../engine/types.ts';
import { attachKeyboardControls } from '../input/keyboard.ts';
import { attachSwipeControls } from '../input/touch.ts';
import { CAMPAIGN_LEVELS, getWorldInfo, WORLDS } from '../levels/index.ts';
import { GameRenderer } from '../render/renderer.ts';
import { PLAYER_PALETTES } from '../render/themes.ts';
import { loadProgress, recordLevelClear, SaveData, saveProgress } from '../storage/progress.ts';

export interface GameViewCallbacks {
  onOpenEditor: (initialLevel: LevelDef) => void;
}

export class GameView {
  private root: HTMLElement;
  private callbacks: GameViewCallbacks;
  private saveData: SaveData;
  private audio: AudioSynth;

  private currentIndex = 0;
  private customLevel: LevelDef | null = null;
  private session!: GameSession;

  private canvas!: HTMLCanvasElement;
  private renderer!: GameRenderer;
  private rafId: number | null = null;

  private levelSelectOpen = false;
  private victoryOpen = false;

  // DOM refs
  private worldPillEl!: HTMLElement;
  private levelNameEl!: HTMLElement;
  private hintBannerEl!: HTMLElement;
  private movesChipEl!: HTMLElement;
  private undoBtn!: HTMLButtonElement;
  private restartBtn!: HTMLButtonElement;
  private switchBtn!: HTMLButtonElement;
  private soundBtn!: HTMLButtonElement;
  private prevBtn!: HTMLButtonElement;
  private nextBtn!: HTMLButtonElement;
  private modalHostEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private toastTimer: number | null = null;

  private cleanups: Array<() => void> = [];

  constructor(root: HTMLElement, callbacks: GameViewCallbacks, sharedLevel?: LevelDef | null) {
    this.root = root;
    this.callbacks = callbacks;
    this.saveData = loadProgress();
    this.audio = new AudioSynth(this.saveData.muted);

    if (sharedLevel) {
      this.customLevel = sharedLevel;
    } else if (this.saveData.lastLevelId) {
      const idx = CAMPAIGN_LEVELS.findIndex((l) => l.id === this.saveData.lastLevelId);
      if (idx >= 0) this.currentIndex = idx;
    }

    this.buildDom();
    this.renderer = new GameRenderer(this.canvas);
    this.loadLevel(this.customLevel ?? CAMPAIGN_LEVELS[this.currentIndex]);
    this.attachInputs();
    this.startLoop();
  }

  private buildDom(): void {
    this.root.innerHTML = `
      <div class="app-shell">
        <header class="top-bar">
          <div class="brand-group">
            <div class="brand-badge" title="Sprout Shift">
              <span class="brand-dot"></span>
              <span class="brand-text">Sprout Shift</span>
            </div>
            <div class="level-meta">
              <div class="level-title-row">
                <span class="world-pill" data-ref="worldPill"></span>
                <span class="level-name" data-ref="levelName"></span>
              </div>
            </div>
          </div>
          <div class="top-actions">
            <div class="stat-chip" data-ref="movesChip"></div>
            <button class="btn btn-icon" data-ref="soundBtn" title="Toggle Sound" aria-label="Toggle Sound"></button>
            <button class="btn" data-ref="levelsBtn" title="Select Level">Levels</button>
            <button class="btn" data-ref="editorBtn" title="Open Level Editor">Editor</button>
          </div>
        </header>

        <main class="stage-wrap">
          <canvas class="game-canvas" data-ref="canvas"></canvas>
          <div class="hint-banner" data-ref="hintBanner" hidden></div>
        </main>

        <footer class="bottom-bar">
          <div class="bottom-group">
            <button class="btn btn-undo" data-ref="undoBtn" title="Undo (Z)">
              ↶ Undo <span class="kbd">Z</span>
            </button>
            <button class="btn" data-ref="restartBtn" title="Restart (R — undoable!)">
              ↺ Reset <span class="kbd">R</span>
            </button>
            <button class="btn btn-switch" data-ref="switchBtn" title="Switch Sprout (Space / Tab)" hidden></button>
          </div>
          <div class="controls-tip">Swipe or Arrow/WASD to move • Reset is undoable</div>
          <div class="bottom-group">
            <button class="btn btn-icon" data-ref="prevBtn" title="Previous Level ([)">‹</button>
            <button class="btn btn-icon" data-ref="nextBtn" title="Next Level (])">›</button>
          </div>
        </footer>

        <div data-ref="modalHost"></div>
        <div class="toast" data-ref="toast" hidden></div>
      </div>
    `;

    const q = <T extends HTMLElement>(ref: string): T =>
      this.root.querySelector(`[data-ref="${ref}"]`) as T;

    this.canvas = q<HTMLCanvasElement>('canvas');
    this.worldPillEl = q('worldPill');
    this.levelNameEl = q('levelName');
    this.hintBannerEl = q('hintBanner');
    this.movesChipEl = q('movesChip');
    this.undoBtn = q<HTMLButtonElement>('undoBtn');
    this.restartBtn = q<HTMLButtonElement>('restartBtn');
    this.switchBtn = q<HTMLButtonElement>('switchBtn');
    this.soundBtn = q<HTMLButtonElement>('soundBtn');
    this.prevBtn = q<HTMLButtonElement>('prevBtn');
    this.nextBtn = q<HTMLButtonElement>('nextBtn');
    this.modalHostEl = q('modalHost');
    this.toastEl = q('toast');

    q<HTMLButtonElement>('levelsBtn').addEventListener('click', () => this.openLevelSelect());
    q<HTMLButtonElement>('editorBtn').addEventListener('click', () => {
      this.callbacks.onOpenEditor(this.session.level);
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
        undoHoldInterval = window.setInterval(() => this.handleUndo(), 85);
      }, 280);
    });
    this.undoBtn.addEventListener('pointerup', stopUndoHold);
    this.undoBtn.addEventListener('pointerleave', stopUndoHold);
    this.undoBtn.addEventListener('pointercancel', stopUndoHold);
    this.undoBtn.addEventListener('click', (e) => {
      // Prevent double undo after pointerdown; still allow keyboard Enter/Space activation
      if (e.detail > 0 || didHoldFire) e.preventDefault();
      else this.handleUndo();
    });

    this.restartBtn.addEventListener('click', () => this.handleRestart());
    this.switchBtn.addEventListener('click', () => this.handleSwitch());
    this.prevBtn.addEventListener('click', () => this.stepLevel(-1));
    this.nextBtn.addEventListener('click', () => this.stepLevel(1));
  }

  private attachInputs(): void {
    const isPlayable = (): boolean => !this.levelSelectOpen && !this.victoryOpen;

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

  destroy(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    for (const fn of this.cleanups) fn();
    this.cleanups.length = 0;
  }

  loadLevel(level: LevelDef, isCustom = false): void {
    this.customLevel = isCustom ? level : null;
    if (!isCustom) {
      const idx = CAMPAIGN_LEVELS.findIndex((l) => l.id === level.id);
      if (idx >= 0) this.currentIndex = idx;
      this.saveData.lastLevelId = level.id;
      saveProgress(this.saveData);
    }

    this.session = new GameSession(level);
    this.victoryOpen = false;
    this.levelSelectOpen = false;
    this.modalHostEl.innerHTML = '';

    const worldInfo = getWorldInfo(level.world);
    this.renderer.setTheme(worldInfo.themeId);
    this.renderer.clearAnimations();
    this.updateHud();
  }

  private stepLevel(delta: number): void {
    const nextIdx = this.currentIndex + delta;
    if (nextIdx < 0 || nextIdx >= CAMPAIGN_LEVELS.length) return;
    this.loadLevel(CAMPAIGN_LEVELS[nextIdx], false);
  }

  private handleMove(dir: Direction): void {
    const prevState = this.session.state;
    const res = this.session.move(dir);
    this.renderer.triggerEvents(res.events, prevState);
    this.playEventSounds(res.events);
    this.updateHud();

    if (res.state.status === 'won' && prevState.status !== 'won') {
      if (!this.customLevel) {
        this.saveData = recordLevelClear(this.saveData, this.session.level.id, res.state.moves);
      }
      window.setTimeout(() => this.openVictoryModal(), 320);
    }
  }

  private handleSwitch(targetIndex?: number): void {
    const res = this.session.switchCharacter(targetIndex);
    if (res.moved) {
      this.audio.playSwitch();
      this.updateHud();
    }
  }

  private handleBoardTap(clientX: number, clientY: number): void {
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
    const prev = this.session.undo();
    if (!prev) return;
    this.victoryOpen = false;
    this.modalHostEl.innerHTML = '';
    this.renderer.clearAnimations();
    this.audio.playUndo();
    this.updateHud();
  }

  private handleRestart(): void {
    if (!this.session.restart()) return;
    this.victoryOpen = false;
    this.modalHostEl.innerHTML = '';
    this.renderer.clearAnimations();
    this.audio.playUndo();
    this.showToast('Level reset — tap Undo to restore');
    this.updateHud();
  }

  private playEventSounds(events: readonly MoveEvent[]): void {
    let playedPrimary = false;
    for (const ev of events) {
      if (ev.type === 'level_won') {
        this.audio.playWin();
        return;
      }
    }
    for (const ev of events) {
      if (ev.type === 'player_exit') {
        this.audio.playExit();
        playedPrimary = true;
      } else if (ev.type === 'block_drop') {
        this.audio.playDrop();
        playedPrimary = true;
      } else if (ev.type === 'turnstile_rotate') {
        this.audio.playRotate();
        playedPrimary = true;
      } else if (ev.type === 'block_push' && !playedPrimary) {
        this.audio.playPush();
        playedPrimary = true;
      } else if (ev.type === 'player_bump') {
        this.audio.playBump();
        playedPrimary = true;
      }
    }
    if (!playedPrimary && events.some((e) => e.type === 'player_move')) {
      this.audio.playStep();
    }
  }

  private showToast(text: string): void {
    this.toastEl.textContent = text;
    this.toastEl.hidden = false;
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.hidden = true;
    }, 2200);
  }

  private updateHud(): void {
    const level = this.session.level;
    const state = this.session.state;

    if (this.customLevel) {
      this.worldPillEl.textContent = 'Custom';
    } else {
      const worldLevels = CAMPAIGN_LEVELS.filter((l) => l.world === level.world);
      const posInWorld = worldLevels.findIndex((l) => l.id === level.id) + 1;
      this.worldPillEl.textContent = `W${level.world}-${posInWorld}`;
    }

    this.levelNameEl.textContent = level.name;

    if (level.subtitle && state.moves < 4) {
      this.hintBannerEl.textContent = level.subtitle;
      this.hintBannerEl.hidden = false;
    } else {
      this.hintBannerEl.hidden = true;
    }

    const parPart =
      level.par !== undefined ? ` <span class="muted">/ Par ${level.par}</span>` : '';
    this.movesChipEl.innerHTML = `<span>${state.moves}</span>${parPart}`;

    this.soundBtn.textContent = this.audio.isMuted ? '🔇' : '🔊';
    this.undoBtn.disabled = !this.session.canUndo;
    this.restartBtn.disabled = state.moves === 0 && !this.session.canUndo;

    const remainingPlayers = state.players.filter((p) => !p.exited);
    if (remainingPlayers.length > 1) {
      const active = state.players[state.activePlayerIndex];
      const pal = PLAYER_PALETTES[(active.id - 1) % PLAYER_PALETTES.length];
      this.switchBtn.hidden = false;
      this.switchBtn.innerHTML = `<span class="sprout-swatch" style="background:${pal.body}"></span> ${pal.name} <span class="kbd">Tab</span>`;
    } else {
      this.switchBtn.hidden = true;
    }

    this.prevBtn.disabled = Boolean(this.customLevel) || this.currentIndex <= 0;
    this.nextBtn.disabled =
      Boolean(this.customLevel) || this.currentIndex >= CAMPAIGN_LEVELS.length - 1;
  }

  private openVictoryModal(): void {
    if (this.session.state.status !== 'won') return;
    this.victoryOpen = true;

    const level = this.session.level;
    const moves = this.session.state.moves;
    const isOptimal = level.par !== undefined && moves <= level.par;
    const hasNext = !this.customLevel && this.currentIndex < CAMPAIGN_LEVELS.length - 1;

    this.modalHostEl.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card victory-card">
          <div class="modal-body">
            <div class="victory-star">${isOptimal ? '⭐' : '🌱'}</div>
            <h2 class="modal-title">${level.name} Cleared!</h2>
            <p style="margin:6px 0 0;color:var(--text-muted);font-size:13.5px;">
              ${isOptimal ? 'Optimal solution! Matched or beat Par.' : 'Great job! Can you match Par?'}
            </p>
            <div class="victory-stats">
              <div class="victory-stat">
                <div class="victory-stat-value">${moves}</div>
                <div class="victory-stat-label">Moves</div>
              </div>
              ${
                level.par !== undefined
                  ? `<div class="victory-stat">
                      <div class="victory-stat-value">${level.par}</div>
                      <div class="victory-stat-label">Par</div>
                    </div>`
                  : ''
              }
            </div>
            <div class="victory-actions">
              <button class="btn" data-action="replay">↺ Replay</button>
              <button class="btn" data-action="levels">Levels</button>
              ${
                hasNext
                  ? '<button class="btn btn-primary" data-action="next">Next Level →</button>'
                  : '<button class="btn btn-primary" data-action="editor">Open Editor</button>'
              }
            </div>
          </div>
        </div>
      </div>
    `;

    this.modalHostEl.querySelector('[data-action="replay"]')?.addEventListener('click', () => {
      this.loadLevel(level, Boolean(this.customLevel));
    });
    this.modalHostEl.querySelector('[data-action="levels"]')?.addEventListener('click', () => {
      this.victoryOpen = false;
      this.openLevelSelect();
    });
    this.modalHostEl.querySelector('[data-action="next"]')?.addEventListener('click', () => {
      this.stepLevel(1);
    });
    this.modalHostEl.querySelector('[data-action="editor"]')?.addEventListener('click', () => {
      this.callbacks.onOpenEditor(level);
    });
  }

  private openLevelSelect(): void {
    this.levelSelectOpen = true;
    const totalCleared = CAMPAIGN_LEVELS.filter((l) => this.saveData.levels[l.id]?.completed).length;

    const sectionsHtml = WORLDS.map((world) => {
      const levels = CAMPAIGN_LEVELS.filter((l) => l.world === world.id);
      if (levels.length === 0) return '';

      const tilesHtml = levels
        .map((lvl, idx) => {
          const prog = this.saveData.levels[lvl.id];
          const isCurrent = !this.customLevel && this.session.level.id === lvl.id;
          const isStar =
            prog?.completed && lvl.par !== undefined && prog.bestMoves <= lvl.par;
          const statusIcon = isStar
            ? '<span class="badge-star" title="Optimal Par">★</span>'
            : prog?.completed
              ? '<span class="badge-done" title="Cleared">✓</span>'
              : '';

          return `
            <button class="level-tile ${isCurrent ? 'current' : ''} ${prog?.completed ? 'done' : ''}" data-level-id="${lvl.id}">
              <div class="level-tile-top">
                <span>W${world.id}-${idx + 1}</span>
                <span>${statusIcon}</span>
              </div>
              <div class="level-tile-name">${lvl.name}</div>
            </button>
          `;
        })
        .join('');

      return `
        <section class="world-section">
          <div class="world-heading">
            <h3>World ${world.id}: ${world.name}</h3>
            <span>${world.subtitle}</span>
          </div>
          <div class="level-grid">${tilesHtml}</div>
        </section>
      `;
    }).join('');

    this.modalHostEl.innerHTML = `
      <div class="modal-backdrop" data-close="backdrop">
        <div class="modal-card">
          <div class="modal-header">
            <h2 class="modal-title">Campaign (${totalCleared}/${CAMPAIGN_LEVELS.length})</h2>
            <button class="btn btn-icon" data-close="btn" aria-label="Close">✕</button>
          </div>
          <div class="modal-body">${sectionsHtml}</div>
        </div>
      </div>
    `;

    const close = (): void => {
      this.levelSelectOpen = false;
      this.modalHostEl.innerHTML = '';
    };

    this.modalHostEl.querySelector('[data-close="btn"]')?.addEventListener('click', close);
    this.modalHostEl.querySelector('[data-close="backdrop"]')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) close();
    });

    this.modalHostEl.querySelectorAll<HTMLButtonElement>('[data-level-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.levelId;
        const found = CAMPAIGN_LEVELS.find((l) => l.id === id);
        if (found) this.loadLevel(found, false);
      });
    });
  }
}
