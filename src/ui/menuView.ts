import { AudioSynth } from '../audio/synth.ts';
import { LevelDef } from '../engine/types.ts';
import { ALL_LEVELS, CAMPAIGN_LEVELS, GENERATED_LEVELS, WorldCategory, WORLDS } from '../levels/index.ts';
import { loadProgress, resetAllProgress, SaveData, saveProgress } from '../storage/progress.ts';

export interface MenuViewCallbacks {
  onPlayLevel: (level: LevelDef) => void;
  onOpenEditor: (initialLevel: LevelDef) => void;
}

export class MenuView {
  private root: HTMLElement;
  private callbacks: MenuViewCallbacks;
  private saveData: SaveData;
  private audio: AudioSynth;
  private showingLevels = false;
  private activeCategory: WorldCategory = 'campaign';
  private confirmReset = false;
  private confirmTimer: number | null = null;

  constructor(
    root: HTMLElement,
    callbacks: MenuViewCallbacks,
    openLevelsInitially = false,
    initialCategory: WorldCategory = 'campaign',
  ) {
    this.root = root;
    this.callbacks = callbacks;
    this.saveData = loadProgress();
    this.audio = new AudioSynth(this.saveData.muted);
    this.showingLevels = openLevelsInitially;
    this.activeCategory = initialCategory;
    this.render();
  }

  private clearConfirmTimer(): void {
    if (this.confirmTimer !== null) {
      window.clearTimeout(this.confirmTimer);
      this.confirmTimer = null;
    }
    this.confirmReset = false;
  }

  private getResumeLevel(): LevelDef {
    if (this.saveData.lastLevelId) {
      const found = ALL_LEVELS.find((l) => l.id === this.saveData.lastLevelId);
      if (found) return found;
    }
    const firstUnsolved = CAMPAIGN_LEVELS.find((l) => !this.saveData.levels[l.id]?.completed);
    return firstUnsolved ?? CAMPAIGN_LEVELS[0];
  }

  private hasAnyProgress(): boolean {
    return (
      Object.keys(this.saveData.levels).length > 0 || Boolean(this.saveData.lastLevelId)
    );
  }

  private handleResetClick(): void {
    if (!this.confirmReset) {
      this.confirmReset = true;
      this.render();
      this.confirmTimer = window.setTimeout(() => {
        this.confirmReset = false;
        this.confirmTimer = null;
        this.render();
      }, 3800);
      return;
    }
    this.clearConfirmTimer();
    this.saveData = resetAllProgress(this.saveData);
    this.audio.playUndo();
    this.render();
  }

  private render(): void {
    if (this.showingLevels) {
      this.renderLevelSelect();
    } else {
      this.renderHome();
    }
  }

  private renderHome(): void {
    const resumeLevel = this.getResumeLevel();
    const totalCleared = ALL_LEVELS.filter(
      (l) => this.saveData.levels[l.id]?.completed,
    ).length;
    const totalStars = ALL_LEVELS.filter((l) => {
      const p = this.saveData.levels[l.id];
      return p?.completed && l.par !== undefined && p.bestMoves <= l.par;
    }).length;

    const hasProgress = this.hasAnyProgress();
    const playLabel = hasProgress ? 'Continue' : 'Play';
    const progressText =
      totalCleared > 0
        ? `${totalCleared} / ${ALL_LEVELS.length} cleared · ★ ${totalStars}`
        : `${CAMPAIGN_LEVELS.length} campaign + ${GENERATED_LEVELS.length} lab puzzles`;

    this.root.innerHTML = `
      <div class="menu-shell">
        <div class="menu-card">
          <div class="menu-emblem" aria-hidden="true">
            <svg viewBox="0 0 64 64" width="64" height="64">
              <ellipse cx="32" cy="54" rx="18" ry="6" fill="rgba(0,0,0,0.28)" />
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
          <p class="menu-subtitle">${progressText}</p>

          <div class="menu-actions">
            <button class="btn btn-primary btn-lg" data-action="play">${playLabel}</button>
            <button class="btn btn-lg" data-action="levels">Worlds</button>
          </div>

          <div class="menu-secondary">
            <button class="btn btn-ghost" data-action="lab">Generated Lab</button>
            <button class="btn btn-ghost" data-action="editor">Editor</button>
            <button class="btn btn-ghost" data-action="sound">
              ${this.audio.isMuted ? '🔇 Sound Off' : '🔊 Sound On'}
            </button>
            ${
              hasProgress
                ? `<button class="btn btn-ghost ${this.confirmReset ? 'btn-danger-ghost' : ''}" data-action="reset">
                    ${this.confirmReset ? 'Confirm Reset?' : 'Reset Progress'}
                  </button>`
                : ''
            }
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('[data-action="play"]')?.addEventListener('click', () => {
      this.clearConfirmTimer();
      this.audio.playSwitch();
      this.callbacks.onPlayLevel(resumeLevel);
    });

    this.root.querySelector('[data-action="levels"]')?.addEventListener('click', () => {
      this.clearConfirmTimer();
      this.audio.playSwitch();
      this.activeCategory = 'campaign';
      this.showingLevels = true;
      this.render();
    });

    this.root.querySelector('[data-action="lab"]')?.addEventListener('click', () => {
      this.clearConfirmTimer();
      this.audio.playSwitch();
      this.activeCategory = 'generated';
      this.showingLevels = true;
      this.render();
    });

    this.root.querySelector('[data-action="editor"]')?.addEventListener('click', () => {
      this.clearConfirmTimer();
      this.callbacks.onOpenEditor(resumeLevel);
    });

    this.root.querySelector('[data-action="sound"]')?.addEventListener('click', () => {
      const muted = this.audio.toggleMute();
      this.saveData.muted = muted;
      saveProgress(this.saveData);
      if (!muted) this.audio.playSwitch();
      this.render();
    });

    this.root.querySelector('[data-action="reset"]')?.addEventListener('click', () => {
      this.handleResetClick();
    });
  }

  private renderLevelSelect(): void {
    const visibleWorlds = WORLDS.filter((w) => w.category === this.activeCategory);
    const categoryLevels =
      this.activeCategory === 'campaign' ? CAMPAIGN_LEVELS : GENERATED_LEVELS;
    const clearedInCat = categoryLevels.filter(
      (l) => this.saveData.levels[l.id]?.completed,
    ).length;
    const hasProgress = this.hasAnyProgress();

    const sectionsHtml = visibleWorlds
      .map((world, wIdx) => {
        const levels = ALL_LEVELS.filter((l) => l.world === world.id);
        if (levels.length === 0) return '';

        const tilesHtml = levels
          .map((lvl, idx) => {
            const prog = this.saveData.levels[lvl.id];
            const isStar =
              prog?.completed && lvl.par !== undefined && prog.bestMoves <= lvl.par;
            const badge = isStar
              ? '<span class="badge-star" title="Optimal Par">★</span>'
              : prog?.completed
                ? '<span class="badge-done" title="Cleared">✓</span>'
                : '';

            const labelNum =
              world.category === 'generated' ? `L${wIdx + 1}-${idx + 1}` : `${world.id}-${idx + 1}`;
            const parMeta = prog?.completed
              ? `${prog.bestMoves}${lvl.par !== undefined ? ` / ${lvl.par}` : ''}`
              : lvl.par !== undefined
                ? `Par ${lvl.par}`
                : '';
            const diffPart =
              world.category === 'generated' && lvl.difficulty !== undefined
                ? ` · D${lvl.difficulty}`
                : '';

            return `
              <button class="level-tile ${prog?.completed ? 'done' : ''}" data-level-id="${lvl.id}">
                <div class="level-tile-top">
                  <span>${labelNum}</span>
                  <span>${badge}</span>
                </div>
                <div class="level-tile-name">${lvl.name}</div>
                <div class="level-tile-par">${parMeta}${diffPart}</div>
              </button>
            `;
          })
          .join('');

        return `
          <section class="world-section">
            <div class="world-heading">
              <h3>${world.category === 'generated' ? `Lab ${wIdx + 1}` : `${world.id}`}. ${world.name}</h3>
              <span>${world.subtitle}</span>
            </div>
            <div class="level-grid">${tilesHtml}</div>
          </section>
        `;
      })
      .join('');

    this.root.innerHTML = `
      <div class="levels-shell">
        <header class="levels-header">
          <button class="btn btn-ghost" data-action="back">← Menu</button>
          <div class="seg-tabs" role="tablist">
            <button class="seg-tab ${this.activeCategory === 'campaign' ? 'active' : ''}" data-cat="campaign">
              Campaign
            </button>
            <button class="seg-tab ${this.activeCategory === 'generated' ? 'active' : ''}" data-cat="generated">
              Generated Lab
            </button>
          </div>
          <span class="levels-count">${clearedInCat} / ${categoryLevels.length}</span>
        </header>
        <div class="levels-scroll">
          <div class="levels-container">
            ${sectionsHtml}
            ${
              hasProgress
                ? `<div class="levels-footer">
                    <button class="btn btn-ghost ${this.confirmReset ? 'btn-danger-ghost' : ''}" data-action="reset">
                      ${this.confirmReset ? 'Tap again to reset all progress' : 'Reset All Progress'}
                    </button>
                  </div>`
                : ''
            }
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('[data-action="back"]')?.addEventListener('click', () => {
      this.clearConfirmTimer();
      this.showingLevels = false;
      this.render();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cat = btn.dataset.cat as WorldCategory;
        if (cat !== this.activeCategory) {
          this.activeCategory = cat;
          this.render();
        }
      });
    });

    this.root.querySelector('[data-action="reset"]')?.addEventListener('click', () => {
      this.handleResetClick();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-level-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.levelId;
        const found = ALL_LEVELS.find((l) => l.id === id);
        if (found) {
          this.clearConfirmTimer();
          this.audio.playSwitch();
          this.callbacks.onPlayLevel(found);
        }
      });
    });
  }

  destroy(): void {
    this.clearConfirmTimer();
  }
}
