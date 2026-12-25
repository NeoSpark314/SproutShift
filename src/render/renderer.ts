import { GameState, MoveEvent, Pos } from '../engine/types.ts';
import {
  AnimationController,
  BoardMetrics,
  DepthRenderItem,
  EditorOverlay,
  roundedRectPath,
} from './animations.ts';
import {
  collectBlockItems,
  collectPlayerItems,
  collectTurnstileItems,
  collectWallItems,
  drawEntityShadows,
} from './drawEntities.ts';
import {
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
  }

  clearAnimations(): void {
    this.anims.clear();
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
    const padX = Math.max(14, this.cssWidth * 0.045);
    const padY = Math.max(66, this.cssHeight * 0.11);
    const availW = Math.max(64, this.cssWidth - padX * 2);
    const availH = Math.max(64, this.cssHeight - padY * 2);

    const tileSize = Math.floor(
      Math.min(availW / state.width, availH / (state.height + 0.35), 78),
    );
    const clampedTile = Math.max(20, tileSize);
    const boardW = clampedTile * state.width;
    const boardH = clampedTile * state.height;
    const depth = Math.max(4, Math.round(clampedTile * 0.19));
    const offsetX = Math.round((this.cssWidth - boardW) * 0.5);
    const offsetY = Math.round((this.cssHeight - boardH) * 0.5 + depth * 0.35);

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

  render(state: GameState, overlay?: EditorOverlay): void {
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;
    this.anims.particles.update(dt);

    const ctx = this.ctx;
    const m = this.computeMetrics(state);
    const theme = this.theme;
    const timeSec = now * 0.001;

    // 1. Background radial vignette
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

    // 2. Tabletop board base shadow
    ctx.save();
    ctx.fillStyle = theme.boardShadow;
    roundedRectPath(
      ctx,
      m.offsetX - 6,
      m.offsetY - m.depth * 0.55,
      m.boardW + 12,
      m.boardH + m.depth * 0.55 + 14,
      14,
    );
    ctx.fill();
    ctx.restore();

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

    // 6. Particles & optional Editor overlay
    this.anims.particles.render(ctx);
    if (overlay) {
      drawEditorOverlay(ctx, state, m, overlay);
    }
  }
}
