import { AudioSynth } from '../audio/synth.ts';
import { LevelDef } from '../engine/types.ts';
import { ALL_LEVELS, WORLD_PACKS, WorldPack, WorldPackId } from '../levels/index.ts';
import { loadProgress, resetAllProgress, SaveData, saveProgress } from '../storage/progress.ts';

export interface MenuViewCallbacks {
  onPlayLevel: (level: LevelDef) => void;
  onOpenEditor: (initialLevel: LevelDef) => void;
}

function packCrestSvg(packId: WorldPackId, accent: string): string {
  switch (packId) {
    case 'gears':
      return `<svg viewBox="0 0 40 40" width="32" height="32" aria-hidden="true">
        <g transform="translate(20 20)">
          <path d="M-3-14h6l1 4 4 1.6 3.5-2.1 4.2 4.2-2.1 3.5 1.6 4 4 1v6l-4 1-1.6 4 2.1 3.5-4.2 4.2-3.5-2.1-4 1.6-1 4h-6l-1-4-4-1.6-3.5 2.1-4.2-4.2 2.1-3.5-1.6-4-4-1v-6l4-1 1.6-4-2.1-3.5 4.2-4.2 3.5 2.1 4-1.6z" fill="${accent}" opacity="0.92"/>
          <circle r="5.5" fill="#172322"/>
          <circle r="2.2" fill="${accent}" opacity="0.85"/>
        </g>
      </svg>`;
    case 'oneway':
      return `<svg viewBox="0 0 40 40" width="32" height="32" aria-hidden="true">
        <rect x="4" y="4" width="32" height="32" rx="9" fill="rgba(0,0,0,0.22)" />
        <path d="M12 12l8 8-8 8M21 12l8 8-8 8" fill="none" stroke="${accent}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
    case 'vault':
      return `<svg viewBox="0 0 40 40" width="32" height="32" aria-hidden="true">
        <ellipse cx="14" cy="24" rx="8.5" ry="7.8" fill="#e35349"/>
        <ellipse cx="11.5" cy="14" rx="4.2" ry="2.1" transform="rotate(-30 11.5 14)" fill="#5cc760"/>
        <ellipse cx="16.5" cy="14" rx="4.2" ry="2.1" transform="rotate(30 16.5 14)" fill="#5cc760"/>
        <circle cx="11.5" cy="23.5" r="1.4" fill="#1b1514"/>
        <circle cx="16.5" cy="23.5" r="1.4" fill="#1b1514"/>
        <ellipse cx="26.5" cy="24" rx="8.5" ry="7.8" fill="#f0b83a"/>
        <ellipse cx="24" cy="14" rx="4.2" ry="2.1" transform="rotate(-30 24 14)" fill="#47bd9e"/>
        <ellipse cx="29" cy="14" rx="4.2" ry="2.1" transform="rotate(30 29 14)" fill="#47bd9e"/>
        <circle cx="24" cy="23.5" r="1.4" fill="#1b1514"/>
        <circle cx="29" cy="23.5" r="1.4" fill="#1b1514"/>
      </svg>`;
    case 'legacy':
      return `<svg viewBox="0 0 40 40" width="32" height="32" aria-hidden="true">
        <rect x="6" y="10" width="28" height="24" rx="6" fill="#8f5422"/>
        <rect x="6" y="6" width="28" height="22" rx="6" fill="${accent}"/>
        <rect x="11" y="11" width="18" height="12" rx="3" fill="none" stroke="rgba(255,244,214,0.45)" stroke-width="2"/>
      </svg>`;
  }
}

export class MenuView {
  private root: HTMLElement;
  private callbacks: MenuViewCallbacks;
  private saveData: SaveData;
  private audio: AudioSynth;

  private openPickerPackId: WorldPackId | null = null;
  private confirmReset = false;
  private confirmTimer: number | null = null;

  private bgCanvas: HTMLCanvasElement | null = null;
  private rafId: number | null = null;
  private onResizeBound: () => void;

  constructor(root: HTMLElement, callbacks: MenuViewCallbacks, openPackPicker?: WorldPackId | null) {
    this.root = root;
    this.callbacks = callbacks;
    this.saveData = loadProgress();
    this.audio = new AudioSynth(this.saveData.muted);
    this.openPickerPackId = openPackPicker ?? null;
    this.onResizeBound = () => this.resizeBgCanvas();

    this.mountShell();
    this.renderContent();
    this.startBackdropLoop();
    window.addEventListener('resize', this.onResizeBound);
  }

  private clearConfirmTimer(): void {
    if (this.confirmTimer !== null) {
      window.clearTimeout(this.confirmTimer);
      this.confirmTimer = null;
    }
    this.confirmReset = false;
  }

  private hasAnyProgress(): boolean {
    return (
      Object.keys(this.saveData.levels).length > 0 ||
      Boolean(this.saveData.lastLevelId) ||
      Object.keys(this.saveData.lastLevelByWorld).length > 0
    );
  }

  private getResumeForPack(pack: WorldPack): { level: LevelDef; index: number; isResume: boolean } {
    const savedId = this.saveData.lastLevelByWorld[pack.id];
    if (savedId) {
      const idx = pack.levels.findIndex((l) => l.id === savedId);
      if (idx >= 0) {
        return { level: pack.levels[idx], index: idx, isResume: true };
      }
    }
    const firstUnsolvedIdx = pack.levels.findIndex((l) => !this.saveData.levels[l.id]?.completed);
    if (firstUnsolvedIdx >= 0) {
      return {
        level: pack.levels[firstUnsolvedIdx],
        index: firstUnsolvedIdx,
        isResume: firstUnsolvedIdx > 0,
      };
    }
    return { level: pack.levels[0], index: 0, isResume: false };
  }

  private handleResetClick(): void {
    if (!this.confirmReset) {
      this.confirmReset = true;
      this.renderContent();
      this.confirmTimer = window.setTimeout(() => {
        this.confirmReset = false;
        this.confirmTimer = null;
        this.renderContent();
      }, 3800);
      return;
    }
    this.clearConfirmTimer();
    this.saveData = resetAllProgress(this.saveData);
    this.audio.playUndo();
    this.renderContent();
  }

  private mountShell(): void {
    this.root.innerHTML = `
      <div class="game-menu">
        <canvas class="menu-bg-canvas" data-ref="bgCanvas" aria-hidden="true"></canvas>
        <div class="menu-layer" data-ref="menuLayer"></div>
      </div>
    `;
    this.bgCanvas = this.root.querySelector<HTMLCanvasElement>('[data-ref="bgCanvas"]');
    this.resizeBgCanvas();
  }

  private resizeBgCanvas(): void {
    if (!this.bgCanvas) return;
    const rect = this.bgCanvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (this.bgCanvas.width !== w || this.bgCanvas.height !== h) {
      this.bgCanvas.width = w;
      this.bgCanvas.height = h;
    }
  }

  /**
   * Subtle animated 2.5D tabletop atmosphere behind the title screen.
   */
  private startBackdropLoop(): void {
    const draw = (now: number): void => {
      const canvas = this.bgCanvas;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const w = canvas.width / dpr;
          const h = canvas.height / dpr;
          const t = now * 0.001;

          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

          // Rich warm forest-slate atmospheric gradient
          const bg = ctx.createRadialGradient(w * 0.5, h * 0.3, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
          bg.addColorStop(0, '#2a3a32');
          bg.addColorStop(0.55, '#1d2722');
          bg.addColorStop(1, '#121815');
          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, w, h);

          // Soft isometric-feel drifting tabletop grid lines
          const step = 54;
          const driftX = (t * 6) % step;
          const driftY = (t * 3.5) % step;
          ctx.strokeStyle = 'rgba(235, 227, 210, 0.032)';
          ctx.lineWidth = 1;
          for (let x = -step + driftX; x < w + step; x += step) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, h);
            ctx.stroke();
          }
          for (let y = -step + driftY; y < h + step; y += step) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
          }

          // Two faint slowly turning clockwork gear silhouettes in corners
          const drawFaintGear = (gx: number, gy: number, r: number, rot: number, color: string): void => {
            ctx.save();
            ctx.translate(gx, gy);
            ctx.rotate(rot);
            ctx.strokeStyle = color;
            ctx.lineWidth = 2;
            const teeth = 10;
            ctx.beginPath();
            for (let i = 0; i < teeth * 2; i++) {
              const rad = i % 2 === 0 ? r : r * 0.84;
              const a = (i * Math.PI) / teeth;
              const px = Math.cos(a) * rad;
              const py = Math.sin(a) * rad;
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          };

          drawFaintGear(w * 0.12, h * 0.22, 68, t * 0.08, 'rgba(45, 183, 199, 0.075)');
          drawFaintGear(w * 0.88, h * 0.78, 86, -t * 0.06, 'rgba(224, 173, 72, 0.065)');

          // Warm softly drifting firefly/pollen motes
          for (let i = 0; i < 14; i++) {
            const seed = i * 73.13;
            const mx = ((Math.sin(seed) * 0.5 + 0.5) * w + Math.sin(t * 0.35 + i) * 28 + w) % w;
            const my = ((Math.cos(seed * 1.7) * 0.5 + 0.5) * h - t * (5 + (i % 4) * 2) % h + h * 10) % h;
            const pulse = 0.25 + 0.55 * (Math.sin(t * 1.4 + i * 2.1) * 0.5 + 0.5);
            ctx.fillStyle = i % 3 === 0 ? `rgba(130, 238, 247, ${pulse * 0.28})` : `rgba(242, 204, 114, ${pulse * 0.3})`;
            ctx.beginPath();
            ctx.arc(mx, my, 1.8 + (i % 3) * 0.8, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      this.rafId = window.requestAnimationFrame(draw);
    };
    this.rafId = window.requestAnimationFrame(draw);
  }

  private renderContent(): void {
    const layer = this.root.querySelector<HTMLElement>('[data-ref="menuLayer"]');
    if (!layer) return;

    const hasProgress = this.hasAnyProgress();
    const totalCleared = ALL_LEVELS.filter((l) => this.saveData.levels[l.id]?.completed).length;
    const totalStars = ALL_LEVELS.filter((l) => {
      const p = this.saveData.levels[l.id];
      return p?.completed && l.par !== undefined && p.bestMoves <= l.par;
    }).length;

    const worldCardsHtml = WORLD_PACKS.map((pack) => {
      const cleared = pack.levels.filter((l) => this.saveData.levels[l.id]?.completed).length;
      const stars = pack.levels.filter((l) => {
        const p = this.saveData.levels[l.id];
        return p?.completed && l.par !== undefined && p.bestMoves <= l.par;
      }).length;
      const total = pack.levels.length;
      const pct = total > 0 ? Math.round((cleared / total) * 100) : 0;
      const resume = this.getResumeForPack(pack);
      const ctaText =
        cleared === total && total > 0
          ? 'Completed · Replay'
          : resume.isResume
            ? `Continue · ${resume.index + 1}. ${resume.level.name}`
            : `Play · 1. ${resume.level.name}`;

      return `
        <div class="world-card" style="--world-accent:${pack.accent}" data-play-pack="${pack.id}" role="button" tabindex="0">
          <div class="world-card-top">
            <div class="world-crest">${packCrestSvg(pack.id, pack.accent)}</div>
            <button class="world-grid-btn" data-pick-pack="${pack.id}" title="Choose Level" aria-label="Choose Level in ${pack.name}">⊞</button>
          </div>
          <div class="world-card-body">
            <h2 class="world-card-title">${pack.name}</h2>
            <div class="world-card-tagline">${pack.tagline}</div>
          </div>
          <div class="world-card-footer">
            <div class="world-progress-row">
              <span class="world-cta">${ctaText}</span>
              <span class="world-stats">${cleared}/${total}${stars > 0 ? ` · ★${stars}` : ''}</span>
            </div>
            <div class="world-bar"><div class="world-bar-fill" style="width:${pct}%"></div></div>
          </div>
        </div>
      `;
    }).join('');

    const pickerPack = this.openPickerPackId
      ? WORLD_PACKS.find((p) => p.id === this.openPickerPackId) ?? null
      : null;

    const pickerHtml = pickerPack ? this.buildPickerModalHtml(pickerPack) : '';

    layer.innerHTML = `
      <header class="menu-corner-bar">
        <div class="menu-progress-pill" ${totalCleared === 0 ? 'hidden' : ''}>
          ${totalCleared}/${ALL_LEVELS.length}${totalStars > 0 ? ` · ★ ${totalStars}` : ''}
        </div>
        <div class="menu-corner-actions">
          ${
            hasProgress
              ? `<button class="hud-btn ${this.confirmReset ? 'hud-btn-danger-wide' : ''}" data-action="reset" title="Reset All Progress" aria-label="Reset All Progress">
                  ${this.confirmReset ? 'Reset all?' : '↺'}
                </button>`
              : ''
          }
          <button class="hud-btn" data-action="editor" title="Level Editor" aria-label="Level Editor">✎</button>
          <button class="hud-btn" data-action="sound" title="Toggle Sound" aria-label="Toggle Sound">
            ${this.audio.isMuted ? '🔇' : '🔊'}
          </button>
        </div>
      </header>

      <main class="menu-stage">
        <div class="menu-hero">
          <div class="menu-emblem" aria-hidden="true">
            <svg viewBox="0 0 64 64" width="58" height="58">
              <ellipse cx="32" cy="54" rx="18" ry="6" fill="rgba(0,0,0,0.32)" />
              <ellipse cx="32" cy="37" rx="19" ry="17" fill="#a62c24" />
              <ellipse cx="32" cy="34" rx="19" ry="17" fill="#e35349" />
              <ellipse cx="26" cy="28" rx="6.5" ry="4.5" transform="rotate(-24 26 28)" fill="#ff7b70" />
              <ellipse cx="24" cy="15" rx="9" ry="4.5" transform="rotate(-34 24 15)" fill="#4fad52" />
              <ellipse cx="40" cy="15" rx="9" ry="4.5" transform="rotate(34 40 15)" fill="#4fad52" />
              <ellipse cx="23" cy="14" rx="4.5" ry="2" transform="rotate(-34 23 14)" fill="#7ed975" />
              <ellipse cx="41" cy="14" rx="4.5" ry="2" transform="rotate(34 41 14)" fill="#7ed975" />
              <circle cx="25.5" cy="34" r="2.8" fill="#1f1a18" />
              <circle cx="38.5" cy="34" r="2.8" fill="#1f1a18" />
              <circle cx="24.6" cy="33" r="1" fill="#ffffff" />
              <circle cx="37.6" cy="33" r="1" fill="#ffffff" />
              <path d="M 29.2 38.5 Q 32 41.2 34.8 38.5" stroke="#1f1a18" stroke-width="1.8" stroke-linecap="round" fill="none" opacity="0.7" />
            </svg>
          </div>
          <h1 class="menu-title">Sprout Shift</h1>
        </div>

        <section class="world-deck" aria-label="Worlds">
          ${worldCardsHtml}
        </section>
      </main>

      ${pickerHtml}
    `;

    // Wire top-right utility buttons
    layer.querySelector('[data-action="editor"]')?.addEventListener('click', () => {
      this.clearConfirmTimer();
      const fallback = this.getResumeForPack(WORLD_PACKS[0]).level;
      this.callbacks.onOpenEditor(fallback);
    });

    layer.querySelector('[data-action="sound"]')?.addEventListener('click', () => {
      const muted = this.audio.toggleMute();
      this.saveData.muted = muted;
      saveProgress(this.saveData);
      if (!muted) this.audio.playSwitch();
      this.renderContent();
    });

    layer.querySelector('[data-action="reset"]')?.addEventListener('click', () => {
      this.handleResetClick();
    });

    // Wire World Cards (direct continue!) & per-world level picker icon
    layer.querySelectorAll<HTMLElement>('[data-play-pack]').forEach((card) => {
      const packId = card.dataset.playPack as WorldPackId;
      const pack = WORLD_PACKS.find((p) => p.id === packId);
      if (!pack) return;

      const launch = (): void => {
        this.clearConfirmTimer();
        this.audio.playSwitch();
        this.callbacks.onPlayLevel(this.getResumeForPack(pack).level);
      };

      card.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('[data-pick-pack]')) return;
        launch();
      });
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          launch();
        }
      });
    });

    layer.querySelectorAll<HTMLButtonElement>('[data-pick-pack]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.clearConfirmTimer();
        this.audio.playSwitch();
        this.openPickerPackId = btn.dataset.pickPack as WorldPackId;
        this.renderContent();
      });
    });

    // Wire Level Picker Modal if open
    if (pickerPack) {
      layer.querySelector('[data-close-picker="btn"]')?.addEventListener('click', () => {
        this.openPickerPackId = null;
        this.renderContent();
      });
      layer.querySelector('[data-close-picker="backdrop"]')?.addEventListener('click', (e) => {
        if (e.target === e.currentTarget) {
          this.openPickerPackId = null;
          this.renderContent();
        }
      });
      layer.querySelectorAll<HTMLButtonElement>('[data-level-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const found = pickerPack.levels.find((l) => l.id === btn.dataset.levelId);
          if (found) {
            this.audio.playSwitch();
            this.callbacks.onPlayLevel(found);
          }
        });
      });
    }
  }

  private buildPickerModalHtml(pack: WorldPack): string {
    const resumeId = this.getResumeForPack(pack).level.id;
    const tilesHtml = pack.levels
      .map((lvl, idx) => {
        const prog = this.saveData.levels[lvl.id];
        const isStar = prog?.completed && lvl.par !== undefined && prog.bestMoves <= lvl.par;
        const isCurrent = lvl.id === resumeId;
        const badge = isStar
          ? '<span class="badge-star">★</span>'
          : prog?.completed
            ? '<span class="badge-done">✓</span>'
            : '';
        const parMeta = prog?.completed
          ? `${prog.bestMoves}${lvl.par !== undefined ? ` / ${lvl.par}` : ''}`
          : lvl.par !== undefined
            ? `Par ${lvl.par}`
            : '';

        return `
          <button class="stage-tile ${prog?.completed ? 'done' : ''} ${isCurrent ? 'current' : ''}" data-level-id="${lvl.id}">
            <div class="stage-tile-top">
              <span class="stage-num">${idx + 1}</span>
              <span>${badge}</span>
            </div>
            <div class="stage-tile-name">${lvl.name}</div>
            <div class="stage-tile-par">${parMeta}</div>
          </button>
        `;
      })
      .join('');

    return `
      <div class="picker-backdrop" data-close-picker="backdrop">
        <div class="picker-board" style="--world-accent:${pack.accent}">
          <div class="picker-header">
            <div class="picker-title-group">
              <span class="picker-crest">${packCrestSvg(pack.id, pack.accent)}</span>
              <div>
                <h2 class="picker-title">${pack.name}</h2>
                <div class="picker-sub">${pack.tagline}</div>
              </div>
            </div>
            <button class="hud-btn" data-close-picker="btn" aria-label="Close">✕</button>
          </div>
          <div class="picker-grid-scroll">
            <div class="picker-grid">${tilesHtml}</div>
          </div>
        </div>
      </div>
    `;
  }

  destroy(): void {
    this.clearConfirmTimer();
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.onResizeBound);
  }
}
