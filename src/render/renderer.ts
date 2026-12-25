import { StarRating } from '../engine/scoring.ts';
import { GameState, MoveEvent, Pos } from '../engine/types.ts';
import {
  AnimationController,
  BoardMetrics,
  DepthRenderItem,
  EditorOverlay,
} from './animations.ts';
import { assetCache } from './assets.ts';
import {
  collectBlockItems,
  collectPlayerItems,
  collectTurnstileItems,
  collectWallItems,
  drawEntityShadows,
} from './drawEntities.ts';
import {
  drawClearStarsBurst,
  drawDioramaTray,
  drawDroppingBlocks,
  drawEditorOverlay,
  drawGroundLayer,
  drawTurnstileFloorHints,
} from './drawTiles.ts';
import { getProceduralTextures, ProceduralTextures } from './textures.ts';
import { ThemeId, WORLD_THEMES, WorldTheme } from './themes.ts';

export type { BoardMetrics, EditorOverlay };

export class GameRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private textures: ProceduralTextures;
  private anims = new AnimationController();
  private theme: WorldTheme = WORLD_THEMES.courtyard;

  private metrics: BoardMetrics = {
    tileSize: 48,
    offsetX: 0,
    offsetY: 0,
    boardW: 0,
    boardH: 0,
    depth: 10,
  };

  private lastFrameTime = performance.now();
  private cssWidth = 1;
  private cssHeight = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not acquire 2D canvas context.');
    }
    this.ctx = ctx;
    this.textures = getProceduralTextures(ctx);
  }

  setTheme(themeId: ThemeId): void {
    this.theme = WORLD_THEMES[themeId] ?? WORLD_THEMES.courtyard;
    // Kick off lazy load for this biome's painted workbench backdrop
    assetCache.getBiomeBackdrop(this.theme.id);
  }

  clearAnimations(): void {
    this.anims.clear();
  }

  triggerClearStars(stars: StarRating): void {
    this.anims.triggerClearStars(stars, this.metrics);
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.cssWidth = Math.max(1, rect.width);
    this.cssHeight = Math.max(1, rect.height);
    const targetW = Math.round(this.cssWidth * dpr);
    const targetH = Math.round(this.cssHeight * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private computeMetrics(state: GameState): BoardMetrics {
    const isPortrait = this.cssHeight > this.cssWidth;
    const padX = isPortrait
      ? Math.max(16, this.cssWidth * 0.045)
      : Math.max(28, this.cssWidth * 0.065);
    const padY = isPortrait
      ? Math.max(76, this.cssHeight * 0.11)
      : Math.max(72, this.cssHeight * 0.12);
    const availW = Math.max(64, this.cssWidth - padX * 2);
    const availH = Math.max(64, this.cssHeight - padY * 2);

    const tileSize = Math.floor(
      Math.min(availW / state.width, availH / (state.height + 0.55), 76),
    );
    const clampedTile = Math.max(20, tileSize);
    const boardW = clampedTile * state.width;
    const boardH = clampedTile * state.height;
    const depth = Math.max(4, Math.round(clampedTile * 0.19));
    const offsetX = Math.round((this.cssWidth - boardW) * 0.5);
    const offsetY = Math.round((this.cssHeight - boardH) * 0.5 + depth * 0.4);

    this.metrics = { tileSize: clampedTile, offsetX, offsetY, boardW, boardH, depth };
    return this.metrics;
  }

  getMetrics(): BoardMetrics {
    return this.metrics;
  }

  screenToGrid(clientX: number, clientY: number, state: GameState): Pos | null {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const { tileSize, offsetX, offsetY } = this.metrics;
    const gx = Math.floor((x - offsetX) / tileSize);
    const gy = Math.floor((y - offsetY) / tileSize);
    if (gx < 0 || gx >= state.width || gy < 0 || gy >= state.height) return null;
    return { x: gx, y: gy };
  }

  triggerEvents(events: readonly MoveEvent[], prevState?: GameState): void {
    this.anims.triggerEvents(events, this.metrics, this.theme, prevState);
  }

  private drawBackdrop(ctx: CanvasRenderingContext2D, theme: WorldTheme): void {
    const bgImg = assetCache.getBiomeBackdrop(theme.id);
    if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
      // Smooth aspect-fill cover crop centered on the viewport
      const imgAspect = bgImg.naturalWidth / bgImg.naturalHeight;
      const viewAspect = this.cssWidth / this.cssHeight;
      let drawW = this.cssWidth;
      let drawH = this.cssHeight;
      if (viewAspect > imgAspect) {
        drawH = this.cssWidth / imgAspect;
      } else {
        drawW = this.cssHeight * imgAspect;
      }
      const dx = (this.cssWidth - drawW) * 0.5;
      const dy = (this.cssHeight - drawH) * 0.5;
      ctx.drawImage(bgImg, dx, dy, drawW, drawH);

      // Whisper-soft paper framing (keeps light watercolor backdrops bright & airy!)
      const vig = ctx.createRadialGradient(
        this.cssWidth * 0.5,
        this.cssHeight * 0.48,
        Math.min(this.cssWidth, this.cssHeight) * 0.34,
        this.cssWidth * 0.5,
        this.cssHeight * 0.5,
        Math.max(this.cssWidth, this.cssHeight) * 0.82,
      );
      if (theme.isDarkBackdrop) {
        vig.addColorStop(0, 'rgba(18, 18, 34, 0.04)');
        vig.addColorStop(1, 'rgba(14, 14, 28, 0.32)');
      } else {
        vig.addColorStop(0, 'rgba(255, 250, 238, 0)');
        vig.addColorStop(1, 'rgba(120, 92, 62, 0.14)');
      }
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, this.cssWidth, this.cssHeight);
      return;
    }

    // Instant procedural fallback while WebP backdrop loads
    const grad = ctx.createRadialGradient(
      this.cssWidth * 0.5,
      this.cssHeight * 0.45,
      Math.min(this.cssWidth, this.cssHeight) * 0.08,
      this.cssWidth * 0.5,
      this.cssHeight * 0.5,
      Math.max(this.cssWidth, this.cssHeight) * 0.75,
    );
    grad.addColorStop(0, theme.bgGlow);
    grad.addColorStop(1, theme.bgOuter);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.cssWidth, this.cssHeight);
  }

  render(state: GameState, overlay?: EditorOverlay): void {
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;
    this.anims.particles.update(dt);

    const ctx = this.ctx;
    const m = this.computeMetrics(state);
    const theme = this.theme;
    const timeSec = now * 0.001;

    // 1. Hand-painted storybook biome tabletop backdrop
    this.drawBackdrop(ctx, theme);

    // 2. Sculpted wooden / stone diorama box casing framing the puzzle grid
    drawDioramaTray(ctx, m, theme, this.textures);

    // 3. Flat ground layer, sweep rings, and dropping block sink animations
    drawGroundLayer(ctx, state, m, theme, this.textures, timeSec);
    drawTurnstileFloorHints(ctx, state, m);
    drawDroppingBlocks(ctx, this.anims.droppingBlocks, m, theme, now);

    // 4. Compute animated transforms once per frame, then draw flat ground shadows
    const blockOffsets = this.anims.computeBlockOffsets(state, now);
    const turnstileAngles = this.anims.computeTurnstileOffsets(state, now);
    const playerVisuals = this.anims.computePlayerVisuals(state, m, now, timeSec);
    drawEntityShadows(ctx, state, m, blockOffsets, turnstileAngles, playerVisuals);

    // 5. Unified Y-sorted 2.5D occlusion pass (back-to-front painter's algorithm)
    const items: DepthRenderItem[] = [];
    collectWallItems(items, ctx, state, m, theme, this.textures);
    collectBlockItems(items, ctx, state, m, theme, this.textures, blockOffsets);
    collectTurnstileItems(items, ctx, state, m, theme, turnstileAngles);
    collectPlayerItems(items, ctx, m, playerVisuals, timeSec);

    items.sort((a, b) => (a.sortY !== b.sortY ? a.sortY - b.sortY : a.tie - b.tie));
    for (const item of items) {
      item.draw();
    }

    // 6. Particles & non-blocking 1-3 star clear celebration burst
    this.anims.particles.render(ctx);
    if (this.anims.clearStars) {
      const alive = drawClearStarsBurst(ctx, this.anims.clearStars, m, now);
      if (!alive) this.anims.clearStars = null;
    }

    // 7. Optional Editor overlay
    if (overlay) {
      drawEditorOverlay(ctx, state, m, overlay);
    }
  }
}
