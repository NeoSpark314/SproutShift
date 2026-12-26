import { AudioSynth } from '../audio/synth.ts';
import { computeStars, summarizeWorldStars } from '../engine/scoring.ts';
import { LevelDef } from '../engine/types.ts';
import { ALL_LEVELS, WORLD_PACKS, WorldPack, WorldPackId } from '../levels/index.ts';
import { assetCache, WORLD_BOX_ASSETS } from '../render/assets.ts';
import {
  computeLevelHash,
  getLevelProgress,
  loadProgress,
  resetAllProgress,
  SaveData,
  saveProgress,
} from '../storage/progress.ts';
import { isFullscreenActive, isFullscreenSupported, toggleFullscreen } from './fullscreen.ts';
import { ICONS, starRowHtml, starSvg } from './icons.ts';

export interface MenuViewCallbacks {
  onPlayLevel: (level: LevelDef, opts?: { fromPicker?: boolean }) => void;
  onOpenEditor: (initialLevel: LevelDef) => void;
}

const MASCOT_EMBLEM_SVG = `<svg viewBox="0 0 96 66" width="80" height="55" aria-hidden="true">
  <ellipse cx="37" cy="56" rx="18" ry="5" fill="rgba(74,53,37,0.18)" />
  <ellipse cx="64" cy="56" rx="14" ry="4" fill="rgba(74,53,37,0.16)" />
  <!-- Lumi (hand-inked golden sprout) -->
  <g transform="translate(63 37)">
    <ellipse cx="-5.5" cy="-13" rx="6.8" ry="3.4" transform="rotate(-32 -5.5 -13)" fill="#55b89e" stroke="#4a3525" stroke-width="2" />
    <ellipse cx="5.5" cy="-13" rx="6.8" ry="3.4" transform="rotate(32 5.5 -13)" fill="#55b89e" stroke="#4a3525" stroke-width="2" />
    <ellipse cx="0" cy="1" rx="14.5" ry="13.5" fill="#f5c249" stroke="#4a3525" stroke-width="2.4" />
    <ellipse cx="-4.5" cy="-3.5" rx="4.8" ry="3" transform="rotate(-24 -4.5 -3.5)" fill="#ffe79e" />
    <circle cx="-4.5" cy="1.5" r="2.2" fill="#3a2518" />
    <circle cx="4.5" cy="1.5" r="2.2" fill="#3a2518" />
    <circle cx="-5.2" cy="0.7" r="0.85" fill="#ffffff" />
    <circle cx="3.8" cy="0.7" r="0.85" fill="#ffffff" />
    <ellipse cx="-8" cy="4.2" rx="2.4" ry="1.4" fill="rgba(235,100,89,0.34)" />
    <ellipse cx="8" cy="4.2" rx="2.4" ry="1.4" fill="rgba(235,100,89,0.34)" />
    <path d="M -2.2 5 Q 0 7.2 2.2 5" stroke="#3a2518" stroke-width="1.6" stroke-linecap="round" fill="none" />
  </g>
  <!-- Pip (hand-inked rosy red hero sprout) -->
  <g transform="translate(36 35)">
    <ellipse cx="-7.5" cy="-16.5" rx="8.8" ry="4.4" transform="rotate(-34 -7.5 -16.5)" fill="#68bd65" stroke="#4a3525" stroke-width="2.2" />
    <ellipse cx="7.5" cy="-16.5" rx="8.8" ry="4.4" transform="rotate(34 7.5 -16.5)" fill="#68bd65" stroke="#4a3525" stroke-width="2.2" />
    <ellipse cx="0" cy="1" rx="18.5" ry="16.5" fill="#eb6459" stroke="#4a3525" stroke-width="2.6" />
    <ellipse cx="-5.5" cy="-4.5" rx="6" ry="3.8" transform="rotate(-24 -5.5 -4.5)" fill="#ff9e94" />
    <circle cx="-6" cy="1.5" r="2.8" fill="#3a2518" />
    <circle cx="6" cy="1.5" r="2.8" fill="#3a2518" />
    <circle cx="-7" cy="0.4" r="1.05" fill="#ffffff" />
    <circle cx="5" cy="0.4" r="1.05" fill="#ffffff" />
    <ellipse cx="-10.5" cy="4.8" rx="3.1" ry="1.7" fill="rgba(255,156,146,0.45)" />
    <ellipse cx="10.5" cy="4.8" rx="3.1" ry="1.7" fill="rgba(255,156,146,0.45)" />
    <path d="M -2.8 5.8 Q 0 8.5 2.8 5.8" stroke="#3a2518" stroke-width="1.9" stroke-linecap="round" fill="none" />
  </g>
</svg>`;

export class MenuView {
  private root: HTMLElement;
  private callbacks: MenuViewCallbacks;
  private saveData: SaveData;
  private audio: AudioSynth;

  private activePackIdx = 0;
  private openPickerPackId: WorldPackId | null = null;
  private confirmReset = false;
  private confirmTimer: number | null = null;

  private bgCanvas: HTMLCanvasElement | null = null;
  private rafId: number | null = null;
  private cleanups: Array<() => void> = [];

  constructor(
    root: HTMLElement,
    audio: AudioSynth,
    callbacks: MenuViewCallbacks,
    initialPackId?: string,
  ) {
    this.root = root;
    this.audio = audio;
    this.callbacks = callbacks;
    this.saveData = loadProgress();
    this.audio.setMuted(this.saveData.muted);

    if (initialPackId) {
      const idx = WORLD_PACKS.findIndex((p) => p.id === initialPackId);
      if (idx >= 0) this.activePackIdx = idx;
    }

    this.mountShell();
    this.renderContent();
    this.startBackdropLoop();
    this.attachGlobalHandlers();
  }

  private attachGlobalHandlers(): void {
    const onResize = (): void => this.resizeBgCanvas();
    window.addEventListener('resize', onResize);
    this.cleanups.push(() => window.removeEventListener('resize', onResize));

    const onFullscreenChange = (): void => this.renderContent();
    document.addEventListener('fullscreenchange', onFullscreenChange);
    this.cleanups.push(() => document.removeEventListener('fullscreenchange', onFullscreenChange));

    const onKeyDown = (e: KeyboardEvent): void => {
      if (this.openPickerPackId) {
        if (e.code === 'Escape') {
          this.openPickerPackId = null;
          this.renderContent();
        }
        return;
      }
      if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        this.shiftBox(1);
      } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        this.shiftBox(-1);
      } else if (e.code === 'Enter' || e.code === 'Space') {
        const active = document.activeElement;
        if (active instanceof HTMLElement && active.closest('button, a, input, select')) {
          return;
        }
        e.preventDefault();
        const pack = WORLD_PACKS[this.activePackIdx];
        if (pack) {
          this.clearConfirmTimer();
          this.audio.playSwitch();
          this.callbacks.onPlayLevel(this.getResumeForPack(pack).level);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    this.cleanups.push(() => window.removeEventListener('keydown', onKeyDown));
  }

  private shiftBox(delta: number): void {
    const n = WORLD_PACKS.length;
    this.activePackIdx = (this.activePackIdx + delta + n) % n;
    this.audio.playSwitch();
    this.renderContent();
  }

  private selectBox(idx: number): void {
    if (idx === this.activePackIdx) return;
    this.activePackIdx = idx;
    this.audio.playSwitch();
    this.renderContent();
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
      Object.keys(this.saveData.lastLevelByWorld).length > 0
    );
  }

  private getResumeForPack(pack: WorldPack): { level: LevelDef; index: number; isResume: boolean } {
    const savedHash = this.saveData.lastLevelByWorld[pack.id];
    if (savedHash) {
      const idx = pack.levels.findIndex((l) => computeLevelHash(l) === savedHash);
      if (idx >= 0) {
        return { level: pack.levels[idx], index: idx, isResume: true };
      }
    }
    const firstUnsolvedIdx = pack.levels.findIndex(
      (l) => !getLevelProgress(this.saveData, l)?.completed,
    );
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
   * Renders the active world's painted storybook workbench backdrop + warm drifting fireflies.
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
          const activePack = WORLD_PACKS[this.activePackIdx] ?? WORLD_PACKS[0];

          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

          // Draw hand-drawn watercolor paper backdrop matching the centered box!
          const bgImg = assetCache.getBiomeBackdrop(activePack.themeId);
          const isNight = activePack.themeId === 'terrace';
          if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
            const imgAspect = bgImg.naturalWidth / bgImg.naturalHeight;
            const viewAspect = w / h;
            let drawW = w;
            let drawH = h;
            if (viewAspect > imgAspect) drawH = w / imgAspect;
            else drawW = h * imgAspect;
            ctx.drawImage(bgImg, (w - drawW) * 0.5, (h - drawH) * 0.5, drawW, drawH);

            // Whisper-soft paper framing (keeps light cream sketchbook paper bright & sunny!)
            const vig = ctx.createRadialGradient(
              w * 0.5,
              h * 0.48,
              Math.min(w, h) * 0.28,
              w * 0.5,
              h * 0.5,
              Math.max(w, h) * 0.84,
            );
            if (isNight) {
              vig.addColorStop(0, 'rgba(20, 20, 42, 0.04)');
              vig.addColorStop(1, 'rgba(14, 14, 30, 0.3)');
            } else {
              vig.addColorStop(0, 'rgba(255, 250, 238, 0)');
              vig.addColorStop(1, 'rgba(130, 102, 70, 0.14)');
            }
            ctx.fillStyle = vig;
            ctx.fillRect(0, 0, w, h);
          } else {
            ctx.fillStyle = isNight ? '#3d4266' : '#f7efdc';
            ctx.fillRect(0, 0, w, h);
          }

          // Gentle hand-drawn floating sparkles / sunlit dust specks
          for (let i = 0; i < 12; i++) {
            const seed = i * 73.13;
            const mx = ((Math.sin(seed) * 0.5 + 0.5) * w + Math.sin(t * 0.4 + i) * 24 + w) % w;
            const my = ((Math.cos(seed * 1.7) * 0.5 + 0.5) * h - (t * (4 + (i % 3) * 2)) % h + h * 10) % h;
            const pulse = 0.25 + 0.55 * (Math.sin(t * 1.5 + i * 2.1) * 0.5 + 0.5);
            ctx.fillStyle = isNight
              ? `rgba(255, 234, 145, ${pulse * 0.6})`
              : `rgba(230, 174, 72, ${pulse * 0.35})`;
            ctx.beginPath();
            ctx.arc(mx, my, 2 + (i % 2) * 1.1, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      this.rafId = window.requestAnimationFrame(draw);
    };
    this.rafId = window.requestAnimationFrame(draw);
  }

  private buildWorldBoxHtml(pack: WorldPack, idx: number, position: 'prev' | 'active' | 'next'): string {
    const summary = summarizeWorldStars(pack.levels, this.saveData.levels, computeLevelHash);
    const resume = this.getResumeForPack(pack);
    const artUrl = WORLD_BOX_ASSETS[pack.id] ?? '';

    const ctaText =
      summary.cleared === summary.total && summary.total > 0
        ? 'Replay Box'
        : resume.isResume
          ? `Continue · ${resume.index + 1}`
          : 'Play';

    return `
      <article
        class="puzzle-box puzzle-box-${position}"
        style="--world-accent:${pack.accent}"
        data-box-index="${idx}"
        data-box-pos="${position}"
      >
        <div class="box-lid-frame">
          <img
            class="box-art"
            src="${artUrl}"
            alt="${pack.name}"
            draggable="false"
            loading="eager"
          />
          <div class="box-art-vignette"></div>
          <div class="box-star-ribbon">
            ${starSvg(true, 17)}
            <span>${summary.earnedStars} / ${summary.maxStars}</span>
          </div>
          <div class="box-stage-count">${summary.cleared}/${summary.total}</div>
        </div>

        <div class="box-plaque">
          <div class="box-heading">
            <h2 class="box-title">${pack.name}</h2>
            <div class="box-tagline">${pack.tagline}</div>
          </div>

          <div class="box-actions">
            <button class="play-wood-btn" data-play-pack="${pack.id}">
              ${ICONS.play}
              <span>${ctaText}</span>
            </button>
            <button
              class="stages-wood-btn"
              data-pick-pack="${pack.id}"
              title="Choose Stage"
              aria-label="Choose Stage in ${pack.name}"
            >
              ${ICONS.grid}
            </button>
          </div>
        </div>
      </article>
    `;
  }

  private renderContent(): void {
    const layer = this.root.querySelector<HTMLElement>('[data-ref="menuLayer"]');
    if (!layer) return;

    const hasProgress = this.hasAnyProgress();
    const totalSummary = summarizeWorldStars(ALL_LEVELS, this.saveData.levels, computeLevelHash);

    const n = WORLD_PACKS.length;
    const prevIdx = (this.activePackIdx - 1 + n) % n;
    const nextIdx = (this.activePackIdx + 1) % n;

    const carouselBoxesHtml = [
      this.buildWorldBoxHtml(WORLD_PACKS[prevIdx], prevIdx, 'prev'),
      this.buildWorldBoxHtml(WORLD_PACKS[this.activePackIdx], this.activePackIdx, 'active'),
      this.buildWorldBoxHtml(WORLD_PACKS[nextIdx], nextIdx, 'next'),
    ].join('');

    const dotsHtml = WORLD_PACKS.map((p, idx) => {
      const isCurrent = idx === this.activePackIdx;
      return `<button
        class="carousel-pip ${isCurrent ? 'active' : ''}"
        style="--pip-accent:${p.accent}"
        data-dot-index="${idx}"
        aria-label="${p.name}"
        title="${p.name}"
      ></button>`;
    }).join('');

    const pickerPack = this.openPickerPackId
      ? WORLD_PACKS.find((p) => p.id === this.openPickerPackId) ?? null
      : null;

    const pickerHtml = pickerPack ? this.buildPickerModalHtml(pickerPack) : '';

    layer.innerHTML = `
      <header class="menu-corner-bar">
        <div class="star-medallion" title="Total Stars Earned">
          ${starSvg(true, 18)}
          <span>${totalSummary.earnedStars} / ${totalSummary.maxStars}</span>
        </div>

        <div class="menu-corner-actions">
          ${
            hasProgress
              ? `<button class="wood-btn ${this.confirmReset ? 'wood-btn-danger-wide' : 'wood-btn-round'}" data-action="reset" title="Reset All Progress" aria-label="Reset All Progress">
                  ${this.confirmReset ? 'Reset all?' : ICONS.trash}
                </button>`
              : ''
          }
          <button class="wood-btn wood-btn-round" data-action="editor" title="Level Editor" aria-label="Level Editor">${ICONS.editor}</button>
          ${
            isFullscreenSupported()
              ? `<button class="wood-btn wood-btn-round" data-action="fullscreen" title="${isFullscreenActive() ? 'Exit Fullscreen' : 'Fullscreen'}" aria-label="${isFullscreenActive() ? 'Exit Fullscreen' : 'Fullscreen'}">
                  ${isFullscreenActive() ? ICONS.fullscreenExit : ICONS.fullscreenEnter}
                </button>`
              : ''
          }
          <button class="wood-btn wood-btn-round" data-action="sound" title="Toggle Sound" aria-label="Toggle Sound">
            ${this.audio.isMuted ? ICONS.soundOff : ICONS.soundOn}
          </button>
        </div>
      </header>

      <main class="menu-stage">
        <div class="menu-hero">
          <div class="menu-emblem">${MASCOT_EMBLEM_SVG}</div>
          <h1 class="menu-title">Sprout Shift</h1>
        </div>

        <section class="box-carousel" data-ref="carousel" aria-label="Puzzle Boxes">
          <button class="carousel-arrow carousel-arrow-left" data-nav="-1" aria-label="Previous World">
            ${ICONS.chevronLeft}
          </button>

          <div class="box-track" data-ref="boxTrack">
            ${carouselBoxesHtml}
          </div>

          <button class="carousel-arrow carousel-arrow-right" data-nav="1" aria-label="Next World">
            ${ICONS.chevronRight}
          </button>
        </section>

        <nav class="carousel-pips" aria-label="World Pagination">
          ${dotsHtml}
        </nav>
      </main>

      <div class="menu-version" aria-hidden="true">v${typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.2.0'}</div>

      ${pickerHtml}
    `;

    // Wire corner actions
    layer.querySelector('[data-action="editor"]')?.addEventListener('click', () => {
      this.clearConfirmTimer();
      const activePack = WORLD_PACKS[this.activePackIdx] ?? WORLD_PACKS[0];
      this.callbacks.onOpenEditor(this.getResumeForPack(activePack).level);
    });

    layer.querySelector('[data-action="fullscreen"]')?.addEventListener('click', () => {
      toggleFullscreen();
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

    // Wire carousel arrows & pips
    layer.querySelectorAll<HTMLButtonElement>('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.clearConfirmTimer();
        this.shiftBox(Number(btn.dataset.nav));
      });
    });

    layer.querySelectorAll<HTMLButtonElement>('[data-dot-index]').forEach((dot) => {
      dot.addEventListener('click', () => {
        this.clearConfirmTimer();
        this.selectBox(Number(dot.dataset.dotIndex));
      });
    });

    // Wire clicking peek boxes to center them, or clicking active box cover to play
    layer.querySelectorAll<HTMLElement>('[data-box-index]').forEach((box) => {
      const pos = box.dataset.boxPos;
      const idx = Number(box.dataset.boxIndex);
      box.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        this.clearConfirmTimer();
        if (pos === 'prev' || pos === 'next') {
          this.selectBox(idx);
        } else {
          const pack = WORLD_PACKS[idx];
          if (pack) {
            this.audio.playSwitch();
            this.callbacks.onPlayLevel(this.getResumeForPack(pack).level);
          }
        }
      });
    });

    // Wire Play and Stage Picker buttons
    layer.querySelectorAll<HTMLButtonElement>('[data-play-pack]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const pack = WORLD_PACKS.find((p) => p.id === btn.dataset.playPack);
        if (!pack) return;
        this.clearConfirmTimer();
        this.audio.playSwitch();
        this.callbacks.onPlayLevel(this.getResumeForPack(pack).level);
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

    // Smooth horizontal swipe gesture on the carousel (Cut-the-Rope mobile feel!)
    const track = layer.querySelector<HTMLElement>('[data-ref="boxTrack"]');
    if (track) {
      let startX = 0;
      let startY = 0;
      let tracking = false;
      track.addEventListener('pointerdown', (e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        startX = e.clientX;
        startY = e.clientY;
        tracking = true;
      });
      track.addEventListener('pointerup', (e) => {
        if (!tracking) return;
        tracking = false;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          this.clearConfirmTimer();
          this.shiftBox(dx < 0 ? 1 : -1);
        }
      });
      track.addEventListener('pointercancel', () => {
        tracking = false;
      });
    }

    // Wire Stage Picker Wooden Tray Modal if open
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
            this.callbacks.onPlayLevel(found, { fromPicker: true });
          }
        });
      });
    }
  }

  private buildPickerModalHtml(pack: WorldPack): string {
    const resumeId = this.getResumeForPack(pack).level.id;
    const summary = summarizeWorldStars(pack.levels, this.saveData.levels, computeLevelHash);

    const tilesHtml = pack.levels
      .map((lvl, idx) => {
        const prog = getLevelProgress(this.saveData, lvl);
        const stars = prog?.completed ? computeStars(prog.bestMoves, lvl.par) : 0;
        const isCurrent = lvl.id === resumeId;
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

    return `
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
  }

  destroy(): void {
    this.clearConfirmTimer();
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    for (const fn of this.cleanups) fn();
    this.cleanups.length = 0;
  }
}
