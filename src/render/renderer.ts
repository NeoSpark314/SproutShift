import {
  Block,
  DIR_DELTA,
  Direction,
  GameState,
  getOneWayDir,
  MoveEvent,
  Player,
  Pos,
} from '../engine/types.ts';
import { ParticleSystem } from './particles.ts';
import { getProceduralTextures, ProceduralTextures } from './textures.ts';
import {
  LINK_GROUP_PALETTES,
  LinkGroupPalette,
  PLAYER_PALETTES,
  ThemeId,
  WORLD_THEMES,
  WorldTheme,
} from './themes.ts';

interface PlayerAnim {
  from: Pos;
  to: Pos;
  start: number;
  duration: number;
}

interface BumpAnim {
  dir: Direction;
  start: number;
  duration: number;
}

interface BlockAnim {
  dx: number;
  dy: number;
  start: number;
  duration: number;
}

interface DroppingBlockAnim {
  cells: readonly Pos[];
  colorIndex: number;
  start: number;
  duration: number;
}

interface TurnstileAnim {
  fromAngleOffset: number;
  start: number;
  duration: number;
}

interface DepthRenderItem {
  sortY: number;
  tie: number;
  draw: () => void;
}

export interface BoardMetrics {
  tileSize: number;
  offsetX: number;
  offsetY: number;
  boardW: number;
  boardH: number;
  depth: number;
}

export interface EditorOverlay {
  hoverCell?: Pos | null;
  dragCells?: readonly Pos[];
  showGridLines?: boolean;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeOutBack(t: number): number {
  const c1 = 1.4;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function dirToAngle(dir: Direction): number {
  switch (dir) {
    case 'E':
      return 0;
    case 'S':
      return Math.PI * 0.5;
    case 'W':
      return Math.PI;
    case 'N':
      return -Math.PI * 0.5;
  }
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export class GameRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private textures: ProceduralTextures;
  private particles = new ParticleSystem();
  private theme: WorldTheme = WORLD_THEMES.courtyard;

  private metrics: BoardMetrics = {
    tileSize: 48,
    offsetX: 0,
    offsetY: 0,
    boardW: 0,
    boardH: 0,
    depth: 10,
  };

  private playerAnims = new Map<number, PlayerAnim>();
  private bumpAnims = new Map<number, BumpAnim>();
  private blockAnims = new Map<string, BlockAnim>();
  private droppingBlocks: DroppingBlockAnim[] = [];
  private turnstileAnims = new Map<string, TurnstileAnim>();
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
    this.playerAnims.clear();
    this.bumpAnims.clear();
    this.blockAnims.clear();
    this.droppingBlocks.length = 0;
    this.turnstileAnims.clear();
    this.particles.clear();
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

  private cellCenterPx(pos: Pos): { x: number; y: number } {
    const { tileSize, offsetX, offsetY } = this.metrics;
    return {
      x: offsetX + (pos.x + 0.5) * tileSize,
      y: offsetY + (pos.y + 0.5) * tileSize,
    };
  }

  triggerEvents(events: readonly MoveEvent[], prevState?: GameState): void {
    const now = performance.now();
    for (const ev of events) {
      switch (ev.type) {
        case 'player_move': {
          const dist = Math.abs(ev.to.x - ev.from.x) + Math.abs(ev.to.y - ev.from.y);
          this.playerAnims.set(ev.playerId, {
            from: ev.from,
            to: ev.to,
            start: now,
            duration: dist > 1 ? Math.min(200, 125 + dist * 22) : 110,
          });
          if (ev.glidedTiles && ev.glidedTiles.length > 0) {
            for (const gt of ev.glidedTiles) {
              const px = this.cellCenterPx(gt);
              this.particles.spawnDust(px.x, px.y, 4);
            }
          }
          break;
        }
        case 'player_bump': {
          this.bumpAnims.set(ev.playerId, {
            dir: ev.dir,
            start: now,
            duration: 120,
          });
          break;
        }
        case 'block_push': {
          const dx = ev.fromCells[0].x - ev.toCells[0].x;
          const dy = ev.fromCells[0].y - ev.toCells[0].y;
          const dist = Math.abs(dx) + Math.abs(dy);
          this.blockAnims.set(ev.blockId, {
            dx,
            dy,
            start: now,
            duration: dist > 1 ? Math.min(210, 120 + dist * 26) : 115,
          });
          const mid = ev.toCells[Math.floor(ev.toCells.length / 2)];
          const px = this.cellCenterPx(mid);
          this.particles.spawnDust(px.x, px.y + this.metrics.tileSize * 0.25, 6);
          break;
        }
        case 'block_drop': {
          const prevBlock = prevState?.blocks.find((b) => b.id === ev.blockId);
          this.droppingBlocks.push({
            cells: ev.cells,
            colorIndex: prevBlock?.colorIndex ?? 0,
            start: now,
            duration: 210,
          });
          for (const c of ev.cells) {
            const px = this.cellCenterPx(c);
            this.particles.spawnSplash(
              px.x,
              px.y,
              this.theme.pitShimmer.replace(/[\d.]+\)$/, '0.9)'),
            );
          }
          break;
        }
        case 'turnstile_rotate': {
          this.turnstileAnims.set(ev.turnstileId, {
            fromAngleOffset: -ev.rotation * (Math.PI * 0.5),
            start: now,
            duration: 145,
          });
          const px = this.cellCenterPx(ev.pivot);
          this.particles.spawnDust(px.x, px.y, 5);
          break;
        }
        case 'player_exit': {
          const px = this.cellCenterPx(ev.pos);
          this.particles.spawnCelebrate(px.x, px.y, 20);
          break;
        }
        case 'level_won': {
          const cx = this.metrics.offsetX + this.metrics.boardW * 0.5;
          const cy = this.metrics.offsetY + this.metrics.boardH * 0.45;
          this.particles.spawnCelebrate(cx, cy, 40);
          break;
        }
        default:
          break;
      }
    }
  }

  render(state: GameState, overlay?: EditorOverlay): void {
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;
    this.particles.update(dt);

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

    // 3. Flat ground layer (floor, pits, filled pits, exits, wall AO)
    this.drawGroundLayer(ctx, state, m, timeSec);

    // 4. Turnstile subtle sweep rings on floor
    this.drawTurnstileFloorHints(ctx, state, m);

    // 5. Dropping block sink animation (above water, below raised 2.5D objects)
    this.drawDroppingBlocks(ctx, m, now);

    // 6. Compute animated positions once per frame, draw all flat ground shadows first
    const blockOffsets = this.computeBlockOffsets(state, now);
    const turnstileAngles = this.computeTurnstileOffsets(state, now);
    const playerVisuals = this.computePlayerVisuals(state, m, now, timeSec);

    this.drawEntityShadows(ctx, state, m, blockOffsets, turnstileAngles, playerVisuals);

    // 7. Unified Y-sorted 2.5D occlusion pass (back-to-front painter's algorithm)
    const items: DepthRenderItem[] = [];
    this.collectWallItems(items, ctx, state, m);
    this.collectBlockItems(items, ctx, state, m, blockOffsets);
    this.collectTurnstileItems(items, ctx, state, m, turnstileAngles);
    this.collectPlayerItems(items, ctx, state, m, playerVisuals, timeSec);

    items.sort((a, b) => (a.sortY !== b.sortY ? a.sortY - b.sortY : a.tie - b.tie));
    for (const item of items) {
      item.draw();
    }

    // 8. Particles (always above board)
    this.particles.render(ctx);

    // 9. Optional Editor Overlay
    if (overlay) {
      this.drawEditorOverlay(ctx, state, m, overlay);
    }
  }

  private computeBlockOffsets(state: GameState, now: number): Map<string, { dx: number; dy: number }> {
    const result = new Map<string, { dx: number; dy: number }>();
    for (const block of state.blocks) {
      const anim = this.blockAnims.get(block.id);
      if (anim) {
        const rawT = (now - anim.start) / anim.duration;
        if (rawT >= 1) {
          this.blockAnims.delete(block.id);
          result.set(block.id, { dx: 0, dy: 0 });
        } else {
          const ease = 1 - easeOutCubic(rawT);
          result.set(block.id, { dx: anim.dx * ease, dy: anim.dy * ease });
        }
      } else {
        result.set(block.id, { dx: 0, dy: 0 });
      }
    }
    return result;
  }

  private computeTurnstileOffsets(state: GameState, now: number): Map<string, number> {
    const result = new Map<string, number>();
    for (const t of state.turnstiles) {
      const anim = this.turnstileAnims.get(t.id);
      if (anim) {
        const rawT = (now - anim.start) / anim.duration;
        if (rawT >= 1) {
          this.turnstileAnims.delete(t.id);
          result.set(t.id, 0);
        } else {
          result.set(t.id, anim.fromAngleOffset * (1 - easeOutBack(rawT)));
        }
      } else {
        result.set(t.id, 0);
      }
    }
    return result;
  }

  private computePlayerVisuals(
    state: GameState,
    m: BoardMetrics,
    now: number,
    timeSec: number,
  ): Array<{
    player: Player;
    idx: number;
    isActive: boolean;
    gx: number;
    gy: number;
    hop: number;
    squash: number;
    idleBob: number;
  }> {
    const ts = m.tileSize;
    const out: Array<{
      player: Player;
      idx: number;
      isActive: boolean;
      gx: number;
      gy: number;
      hop: number;
      squash: number;
      idleBob: number;
    }> = [];

    for (let idx = 0; idx < state.players.length; idx++) {
      const p = state.players[idx];
      if (p.exited) continue;
      const isActive = idx === state.activePlayerIndex && state.status === 'playing';

      let gx = p.pos.x;
      let gy = p.pos.y;
      let hop = 0;
      let squash = 0;

      const anim = this.playerAnims.get(p.id);
      if (anim) {
        const rawT = (now - anim.start) / anim.duration;
        if (rawT >= 1) {
          this.playerAnims.delete(p.id);
        } else {
          const t = easeOutCubic(rawT);
          gx = anim.from.x + (anim.to.x - anim.from.x) * t;
          gy = anim.from.y + (anim.to.y - anim.from.y) * t;
          hop = Math.sin(rawT * Math.PI) * ts * 0.22;
          squash = Math.sin(rawT * Math.PI) * 0.11;
        }
      }

      const bump = this.bumpAnims.get(p.id);
      if (bump) {
        const rawT = (now - bump.start) / bump.duration;
        if (rawT >= 1) {
          this.bumpAnims.delete(p.id);
        } else {
          const d = DIR_DELTA[bump.dir];
          const impulse = Math.sin(rawT * Math.PI) * 0.16;
          gx += d.x * impulse;
          gy += d.y * impulse;
        }
      }

      const idleBob = isActive
        ? Math.sin(timeSec * 4.2) * ts * 0.032
        : Math.sin(timeSec * 2.2 + p.id) * ts * 0.015;

      out.push({ player: p, idx, isActive, gx, gy, hop, squash, idleBob });
    }
    return out;
  }

  private drawEntityShadows(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    m: BoardMetrics,
    blockOffsets: Map<string, { dx: number; dy: number }>,
    turnstileAngles: Map<string, number>,
    playerVisuals: ReturnType<GameRenderer['computePlayerVisuals']>,
  ): void {
    const { tileSize: ts, offsetX: ox, offsetY: oy } = m;
    const pad = Math.max(2, ts * 0.065);
    const armThickness = Math.max(8, ts * 0.34);
    const armLen = ts * 1.32;

    // Block shadows
    ctx.save();
    ctx.fillStyle = 'rgba(10, 14, 12, 0.27)';
    for (const block of state.blocks) {
      const off = blockOffsets.get(block.id) ?? { dx: 0, dy: 0 };
      const cellSet = new Set(block.cells.map((c) => `${c.x},${c.y}`));
      const has = (x: number, y: number): boolean => cellSet.has(`${x},${y}`);
      for (const c of block.cells) {
        const x = ox + (c.x + off.dx) * ts;
        const y = oy + (c.y + off.dy) * ts;
        const l = has(c.x - 1, c.y) ? 0 : pad;
        const r = has(c.x + 1, c.y) ? 0 : pad;
        const t = has(c.x, c.y - 1) ? 0 : pad;
        const b = has(c.x, c.y + 1) ? 0 : pad;
        roundedRectPath(ctx, x + l + 2, y + t + 5, ts - l - r, ts - t - b, 6);
        ctx.fill();
      }
    }

    // Turnstile shadows
    for (const t of state.turnstiles) {
      const angleOffset = turnstileAngles.get(t.id) ?? 0;
      const cx = ox + (t.pivot.x + 0.5) * ts;
      const cy = oy + (t.pivot.y + 0.5) * ts;
      ctx.save();
      ctx.translate(cx, cy + 4);
      for (const arm of t.arms) {
        ctx.save();
        ctx.rotate(dirToAngle(arm) + angleOffset);
        roundedRectPath(ctx, 0, -armThickness * 0.5, armLen, armThickness, armThickness * 0.42);
        ctx.fill();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(0, 0, ts * 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Player ground selection rings & drop shadows
    const remainingCount = state.players.filter((pl) => !pl.exited).length;
    for (const pv of playerVisuals) {
      const palette = PLAYER_PALETTES[(pv.player.id - 1) % PLAYER_PALETTES.length];
      const cx = ox + (pv.gx + 0.5) * ts;
      const cy = oy + (pv.gy + 0.5) * ts;

      if (pv.isActive && remainingCount > 1) {
        ctx.save();
        ctx.strokeStyle = palette.ring;
        ctx.lineWidth = Math.max(2, ts * 0.06);
        ctx.beginPath();
        ctx.ellipse(cx, cy + ts * 0.16, ts * 0.38, ts * 0.25, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (pv.isActive) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
        ctx.lineWidth = Math.max(1.5, ts * 0.04);
        ctx.beginPath();
        ctx.ellipse(cx, cy + ts * 0.18, ts * 0.33, ts * 0.21, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      ctx.fillStyle = 'rgba(8, 12, 10, 0.3)';
      const shadowScale = Math.max(0.65, 1 - pv.hop / (ts * 0.6));
      ctx.beginPath();
      ctx.ellipse(
        cx,
        cy + ts * 0.2,
        ts * 0.3 * shadowScale,
        ts * 0.17 * shadowScale,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.restore();
  }

  private collectWallItems(
    items: DepthRenderItem[],
    ctx: CanvasRenderingContext2D,
    state: GameState,
    m: BoardMetrics,
  ): void {
    const theme = this.theme;
    const { tileSize: ts, offsetX: ox, offsetY: oy, depth } = m;
    const isWall = (x: number, y: number): boolean =>
      x >= 0 &&
      x < state.width &&
      y >= 0 &&
      y < state.height &&
      state.tiles[y * state.width + x] === 'wall';

    for (let y = 0; y < state.height; y++) {
      // Collect whole wall row at depth y so horizontal seams stay crisp
      let hasWallInRow = false;
      for (let x = 0; x < state.width; x++) {
        if (isWall(x, y)) {
          hasWallInRow = true;
          break;
        }
      }
      if (!hasWallInRow) continue;

      const rowY = y;
      items.push({
        sortY: rowY,
        tie: 1,
        draw: () => {
          for (let x = 0; x < state.width; x++) {
            if (!isWall(x, rowY)) continue;
            const px = ox + x * ts;
            const py = oy + rowY * ts;
            const wallSouth = isWall(x, rowY + 1);
            const wallNorth = isWall(x, rowY - 1);
            const wallWest = isWall(x - 1, rowY);
            const wallEast = isWall(x + 1, rowY);

            if (!wallSouth) {
              ctx.fillStyle = theme.wallSide;
              ctx.fillRect(px, py + ts - depth, ts, depth);
              ctx.fillStyle = theme.wallBorder;
              ctx.fillRect(px, py + ts - 2, ts, 2);
            }

            const topY = py - depth;
            const capH = wallSouth ? ts + 1 : ts;
            ctx.fillStyle = theme.wallTop;
            ctx.fillRect(px, topY, ts + (wallEast ? 1 : 0), capH);

            if (this.textures.stonePattern) {
              ctx.fillStyle = this.textures.stonePattern;
              ctx.fillRect(px, topY, ts, capH);
            }

            const bevel = Math.max(2, ts * 0.07);
            if (!wallNorth) {
              ctx.fillStyle = theme.wallHighlight;
              ctx.fillRect(px, topY, ts, bevel);
            }
            if (!wallWest) {
              ctx.fillStyle = theme.wallHighlight;
              ctx.fillRect(px, topY, bevel * 0.8, capH);
            }
            if (!wallSouth) {
              ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
              ctx.fillRect(px, topY + ts - bevel, ts, bevel);
            }
            if (!wallEast) {
              ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
              ctx.fillRect(px + ts - bevel * 0.8, topY, bevel * 0.8, capH);
            }
          }
        },
      });
    }
  }

  private collectBlockItems(
    items: DepthRenderItem[],
    ctx: CanvasRenderingContext2D,
    state: GameState,
    m: BoardMetrics,
    blockOffsets: Map<string, { dx: number; dy: number }>,
  ): void {
    const { tileSize: ts, offsetX: ox, offsetY: oy, depth } = m;
    const blockDepth = Math.round(depth * 0.86);
    const pad = Math.max(2, ts * 0.065);

    for (const block of state.blocks) {
      const palette = this.theme.blocks[block.colorIndex % this.theme.blocks.length];
      const off = blockOffsets.get(block.id) ?? { dx: 0, dy: 0 };
      const animX = off.dx * ts;
      const animY = off.dy * ts;
      const cellSet = new Set(block.cells.map((c) => `${c.x},${c.y}`));
      const has = (x: number, y: number): boolean => cellSet.has(`${x},${y}`);

      // Group cells of this block by their grid row so tall (1x2 / 2x2) blocks occlude
      // accurately against walls, players, and turnstiles on every row!
      const rowsMap = new Map<number, Pos[]>();
      for (const c of block.cells) {
        const list = rowsMap.get(c.y) ?? [];
        list.push(c);
        rowsMap.set(c.y, list);
      }

      for (const [gridRow, rowCells] of rowsMap.entries()) {
        items.push({
          sortY: gridRow + off.dy,
          tie: 2,
          draw: () => {
            this.drawBlockRowSlice(
              ctx,
              block,
              rowCells,
              has,
              palette,
              ox + animX,
              oy + animY,
              ts,
              blockDepth,
              pad,
            );
          },
        });
      }
    }
  }

  private drawBlockRowSlice(
    ctx: CanvasRenderingContext2D,
    block: Block,
    rowCells: readonly Pos[],
    has: (x: number, y: number) => boolean,
    palette: WorldTheme['blocks'][number],
    baseX: number,
    baseY: number,
    ts: number,
    blockDepth: number,
    pad: number,
  ): void {
    // 1. Extruded front skirt for cells without a southern neighbor in this block
    for (const c of rowCells) {
      if (has(c.x, c.y + 1)) continue;
      const x = baseX + c.x * ts;
      const y = baseY + c.y * ts;
      const l = has(c.x - 1, c.y) ? 0 : pad;
      const r = has(c.x + 1, c.y) ? 0 : pad;
      ctx.fillStyle = palette.side;
      roundedRectPath(
        ctx,
        x + l,
        y + ts - pad - blockDepth - 2,
        ts - l - r,
        blockDepth + 2,
        5,
      );
      ctx.fill();

      ctx.fillStyle = palette.border;
      ctx.fillRect(x + l + 2, y + ts - pad - 2, ts - l - r - 4, 2);
    }

    // 2. Elevated top surface for this row slice
    for (const c of rowCells) {
      const x = baseX + c.x * ts;
      const y = baseY + c.y * ts - blockDepth;
      const l = has(c.x - 1, c.y) ? 0 : pad;
      const r = has(c.x + 1, c.y) ? 0 : pad;
      const t = has(c.x, c.y - 1) ? 0 : pad;
      const b = has(c.x, c.y + 1) ? 0 : pad;
      const w = ts - l - r + (has(c.x + 1, c.y) ? 1 : 0);
      const h = ts - t - b + (has(c.x, c.y + 1) ? 1 : 0);

      ctx.fillStyle = palette.top;
      roundedRectPath(
        ctx,
        x + l,
        y + t,
        w,
        h,
        has(c.x - 1, c.y) || has(c.x + 1, c.y) || has(c.x, c.y - 1) || has(c.x, c.y + 1) ? 3 : 6,
      );
      ctx.fill();

      if (this.textures.woodPattern) {
        ctx.fillStyle = this.textures.woodPattern;
        ctx.fillRect(x + l, y + t, w, h);
      }

      const bev = Math.max(2, ts * 0.065);
      if (!has(c.x, c.y - 1)) {
        ctx.fillStyle = palette.topHighlight;
        ctx.fillRect(x + l + 2, y + t + 1, Math.max(0, w - 4), bev);
      }
      if (!has(c.x, c.y + 1)) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
        ctx.fillRect(x + l + 2, y + t + h - bev, Math.max(0, w - 4), bev);
      }

      // Inlay detail
      ctx.strokeStyle = palette.inlay;
      ctx.lineWidth = Math.max(1.2, ts * 0.032);
      const inset = ts * 0.2;
      if (block.cells.length === 1) {
        roundedRectPath(ctx, x + inset, y + inset, ts - inset * 2, ts - inset * 2, 4);
        ctx.stroke();
      } else {
        ctx.fillStyle = palette.inlay;
        if (has(c.x + 1, c.y)) {
          ctx.fillRect(x + ts - ts * 0.14, y + ts * 0.36, ts * 0.28, ts * 0.28);
        }
        // Draw vertical connector across top seam (so row y cleanly joins row y-1!)
        if (has(c.x, c.y - 1)) {
          ctx.fillRect(x + ts * 0.36, y - ts * 0.14, ts * 0.28, ts * 0.28);
        }
      }

      // Outer exposed borders for this row slice
      ctx.save();
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (!has(c.x, c.y - 1)) {
        ctx.moveTo(x + l, y + t);
        ctx.lineTo(x + ts - r, y + t);
      }
      if (!has(c.x, c.y + 1)) {
        ctx.moveTo(x + l, y + ts - b);
        ctx.lineTo(x + ts - r, y + ts - b);
      }
      if (!has(c.x - 1, c.y)) {
        ctx.moveTo(x + l, y + t);
        ctx.lineTo(x + l, y + ts - b);
      }
      if (!has(c.x + 1, c.y)) {
        ctx.moveTo(x + ts - r, y + t);
        ctx.lineTo(x + ts - r, y + ts - b);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  private collectTurnstileItems(
    items: DepthRenderItem[],
    ctx: CanvasRenderingContext2D,
    state: GameState,
    m: BoardMetrics,
    turnstileAngles: Map<string, number>,
  ): void {
    const theme = this.theme;
    const { tileSize: ts, offsetX: ox, offsetY: oy, depth } = m;
    const lift = depth * 0.72;
    const armThickness = Math.max(8, ts * 0.34);
    const armLen = ts * 1.32;

    for (const t of state.turnstiles) {
      const angleOffset = turnstileAngles.get(t.id) ?? 0;
      const cx = ox + (t.pivot.x + 0.5) * ts;
      const cy = oy + (t.pivot.y + 0.5) * ts;
      const linkPal =
        t.linkGroup !== undefined
          ? LINK_GROUP_PALETTES[(t.linkGroup - 1) % LINK_GROUP_PALETTES.length]
          : null;

      // Each arm sorts by its own vertical reach so N arms tuck behind row py
      // and S arms project properly in front of row py (yet behind row py+1 walls/entities!)
      for (const arm of t.arms) {
        const angle = dirToAngle(arm) + angleOffset;
        const armSortY = t.pivot.y + Math.sin(angle) * 0.45;
        items.push({
          sortY: armSortY,
          tie: 3,
          draw: () => {
            this.drawTurnstileArm(ctx, cx, cy, angle, lift, armLen, armThickness, ts, theme, linkPal);
          },
        });
      }

      // Central hub always crowns the arm roots while staying behind row py+1
      items.push({
        sortY: t.pivot.y + 0.5,
        tie: 4,
        draw: () => {
          this.drawTurnstileHub(ctx, cx, cy, lift, ts, theme, linkPal, angleOffset);
        },
      });
    }
  }

  private drawTurnstileArm(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    angle: number,
    lift: number,
    armLen: number,
    armThickness: number,
    ts: number,
    theme: WorldTheme,
    linkPal: LinkGroupPalette | null,
  ): void {
    // Lower extruded side
    ctx.save();
    ctx.translate(cx, cy - lift * 0.25);
    ctx.rotate(angle);
    ctx.fillStyle = theme.armSide;
    roundedRectPath(ctx, 0, -armThickness * 0.5, armLen, armThickness, armThickness * 0.42);
    ctx.fill();
    ctx.restore();

    // Elevated top face + end cap (brass or linked gear color)
    ctx.save();
    ctx.translate(cx, cy - lift);
    ctx.rotate(angle);

    ctx.fillStyle = theme.armTop;
    roundedRectPath(ctx, 0, -armThickness * 0.5, armLen, armThickness, armThickness * 0.42);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 245, 224, 0.2)';
    roundedRectPath(
      ctx,
      ts * 0.16,
      -armThickness * 0.32,
      armLen - ts * 0.34,
      armThickness * 0.26,
      3,
    );
    ctx.fill();

    ctx.fillStyle = linkPal ? linkPal.metal : theme.armTip;
    ctx.beginPath();
    ctx.arc(armLen - armThickness * 0.48, 0, armThickness * 0.32, 0, Math.PI * 2);
    ctx.fill();

    if (linkPal) {
      ctx.fillStyle = linkPal.highlight;
      ctx.beginPath();
      ctx.arc(
        armLen - armThickness * 0.52,
        -armThickness * 0.08,
        armThickness * 0.12,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.restore();
  }

  private drawTurnstileHub(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    lift: number,
    ts: number,
    theme: WorldTheme,
    linkPal: LinkGroupPalette | null,
    angleOffset: number,
  ): void {
    const hubR = ts * 0.31;
    const metal = linkPal ? linkPal.metal : theme.pivotMetal;
    const highlight = linkPal ? linkPal.highlight : theme.pivotHighlight;
    const side = linkPal ? linkPal.side : theme.pivotSide;

    ctx.fillStyle = side;
    ctx.beginPath();
    ctx.arc(cx, cy - lift * 0.2, hubR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(cx - hubR, cy - lift * 1.15, hubR * 2, lift * 0.95);

    if (linkPal) {
      // Toothed gear crown for linked/geared turnstiles
      const teeth = 8;
      const outerR = hubR * 1.18;
      const innerR = hubR * 0.86;
      const capY = cy - lift * 1.15;

      ctx.save();
      ctx.translate(cx, capY);
      ctx.rotate(angleOffset);

      ctx.fillStyle = side;
      ctx.beginPath();
      for (let i = 0; i < teeth * 2; i++) {
        const r = i % 2 === 0 ? outerR : innerR;
        const a = (i * Math.PI) / teeth;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r + 2.5;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = metal;
      ctx.beginPath();
      for (let i = 0; i < teeth * 2; i++) {
        const r = i % 2 === 0 ? outerR : innerR;
        const a = (i * Math.PI) / teeth;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = highlight;
      ctx.beginPath();
      ctx.arc(-hubR * 0.16, -hubR * 0.16, hubR * 0.45, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = side;
      ctx.beginPath();
      ctx.arc(0, 0, hubR * 0.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
      return;
    }

    ctx.fillStyle = metal;
    ctx.beginPath();
    ctx.arc(cx, cy - lift * 1.15, hubR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = highlight;
    ctx.beginPath();
    ctx.arc(cx - hubR * 0.22, cy - lift * 1.15 - hubR * 0.22, hubR * 0.42, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = side;
    ctx.beginPath();
    ctx.arc(cx, cy - lift * 1.15, hubR * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  private collectPlayerItems(
    items: DepthRenderItem[],
    ctx: CanvasRenderingContext2D,
    _state: GameState,
    m: BoardMetrics,
    playerVisuals: ReturnType<GameRenderer['computePlayerVisuals']>,
    timeSec: number,
  ): void {
    const { tileSize: ts, offsetX: ox, offsetY: oy } = m;

    for (const pv of playerVisuals) {
      const palette = PLAYER_PALETTES[(pv.player.id - 1) % PLAYER_PALETTES.length];
      const cx = ox + (pv.gx + 0.5) * ts;
      const cy = oy + (pv.gy + 0.5) * ts;

      items.push({
        sortY: pv.gy,
        tie: 5,
        draw: () => {
          const bodyY = cy - ts * 0.08 - pv.hop - pv.idleBob;
          const rx = ts * 0.33 * (1 - pv.squash * 0.5);
          const ry = ts * 0.31 * (1 + pv.squash);

          ctx.fillStyle = palette.bodyShadow;
          ctx.beginPath();
          ctx.ellipse(cx, bodyY + ts * 0.06, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = palette.body;
          ctx.beginPath();
          ctx.ellipse(cx, bodyY, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = palette.bodyHighlight;
          ctx.beginPath();
          ctx.ellipse(cx - rx * 0.28, bodyY - ry * 0.28, rx * 0.36, ry * 0.25, -0.45, 0, Math.PI * 2);
          ctx.fill();

          const leafWave = Math.sin(timeSec * 3.6 + pv.player.id * 1.7) * 0.12;
          this.drawSproutLeaves(
            ctx,
            cx,
            bodyY - ry * 0.85,
            ts,
            palette.leaf,
            palette.leafHighlight,
            leafWave,
          );
          this.drawSproutFace(ctx, cx, bodyY, ts, pv.player, timeSec);
        },
      });
    }
  }

  private drawGroundLayer(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    m: BoardMetrics,
    timeSec: number,
  ): void {
    const theme = this.theme;
    const { tileSize: ts, offsetX: ox, offsetY: oy } = m;

    ctx.save();
    roundedRectPath(ctx, ox, oy, m.boardW, m.boardH, 10);
    ctx.clip();

    for (let y = 0; y < state.height; y++) {
      for (let x = 0; x < state.width; x++) {
        const tile = state.tiles[y * state.width + x];
        const px = ox + x * ts;
        const py = oy + y * ts;

        if (tile === 'pit') {
          ctx.fillStyle = theme.pitRim;
          ctx.fillRect(px, py, ts, ts);

          const rim = Math.max(2, ts * 0.08);
          const waterGrad = ctx.createLinearGradient(px, py, px, py + ts);
          waterGrad.addColorStop(0, theme.pitDeep);
          waterGrad.addColorStop(1, theme.pitShallow);
          ctx.fillStyle = waterGrad;
          ctx.fillRect(px + rim, py + rim * 1.4, ts - rim * 2, ts - rim * 2.1);

          ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
          ctx.fillRect(px + rim, py + rim * 1.4, ts - rim * 2, Math.max(3, ts * 0.11));

          const wave = Math.sin(timeSec * 2.1 + x * 1.3 + y * 0.9);
          const wave2 = Math.cos(timeSec * 1.6 + x * 0.8 - y * 1.4);
          ctx.fillStyle = theme.pitShimmer;
          ctx.beginPath();
          ctx.roundRect(
            px + ts * (0.2 + wave * 0.05),
            py + ts * 0.42,
            ts * 0.34,
            Math.max(2, ts * 0.06),
            2,
          );
          ctx.roundRect(
            px + ts * (0.44 + wave2 * 0.05),
            py + ts * 0.67,
            ts * 0.28,
            Math.max(2, ts * 0.055),
            2,
          );
          ctx.fill();
        } else {
          ctx.fillStyle = (x + y) % 2 === 0 ? theme.floorA : theme.floorB;
          ctx.fillRect(px, py, ts, ts);

          ctx.strokeStyle = theme.floorLine;
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 0.5, py + 0.5, ts - 1, ts - 1);

          if (tile === 'filled_pit') {
            const pad = Math.max(2, ts * 0.07);
            ctx.fillStyle = theme.pitRim;
            ctx.fillRect(px + 1, py + 1, ts - 2, ts - 2);
            ctx.fillStyle = theme.filledTop;
            roundedRectPath(ctx, px + pad, py + pad, ts - pad * 2, ts - pad * 2, 4);
            ctx.fill();
            ctx.strokeStyle = theme.filledBorder;
            ctx.lineWidth = 1.5;
            ctx.stroke();

            ctx.strokeStyle = 'rgba(255,255,255,0.22)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(px + pad + 4, py + ts * 0.5);
            ctx.lineTo(px + ts - pad - 4, py + ts * 0.5);
            ctx.stroke();
          } else if (tile === 'exit') {
            this.drawExitStairs(ctx, px, py, ts, timeSec);
          } else {
            const oneWayDir = getOneWayDir(tile);
            if (oneWayDir) {
              this.drawOneWayTile(ctx, px, py, ts, oneWayDir, timeSec);
            }
          }

          if (y > 0 && state.tiles[(y - 1) * state.width + x] === 'wall' && tile !== 'wall') {
            const ao = ctx.createLinearGradient(px, py, px, py + ts * 0.28);
            ao.addColorStop(0, 'rgba(0, 0, 0, 0.22)');
            ao.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = ao;
            ctx.fillRect(px, py, ts, ts * 0.28);
          }
        }
      }
    }

    if (this.textures.stonePattern) {
      ctx.fillStyle = this.textures.stonePattern;
      ctx.fillRect(ox, oy, m.boardW, m.boardH);
    }

    ctx.restore();
  }

  private drawExitStairs(
    ctx: CanvasRenderingContext2D,
    px: number,
    py: number,
    ts: number,
    timeSec: number,
  ): void {
    const theme = this.theme;
    const pad = ts * 0.1;
    const inner = ts - pad * 2;
    const pulse = 0.65 + 0.35 * Math.sin(timeSec * 3.2);

    const glow = ctx.createRadialGradient(
      px + ts * 0.5,
      py + ts * 0.5,
      ts * 0.1,
      px + ts * 0.5,
      py + ts * 0.5,
      ts * 0.58,
    );
    glow.addColorStop(0, theme.exitGlow);
    glow.addColorStop(1, 'rgba(255, 220, 120, 0)');
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = glow;
    ctx.fillRect(px - ts * 0.1, py - ts * 0.1, ts * 1.2, ts * 1.2);
    ctx.restore();

    ctx.fillStyle = theme.exitBase;
    roundedRectPath(ctx, px + pad, py + pad, inner, inner, 5);
    ctx.fill();

    const steps = 4;
    const stepH = (inner - 4) / steps;
    for (let i = 0; i < steps; i++) {
      const shade = 1 - i * 0.17;
      ctx.fillStyle = theme.exitStep;
      ctx.save();
      ctx.globalAlpha = shade;
      const sx = px + pad + 3 + i * (inner * 0.08);
      const sw = inner - 6 - i * (inner * 0.08);
      const sy = py + pad + 2 + i * stepH;
      ctx.fillRect(sx, sy, sw, Math.max(2, stepH - 2));
      ctx.restore();
    }

    ctx.strokeStyle = theme.exitStep;
    ctx.lineWidth = 2;
    roundedRectPath(ctx, px + pad, py + pad, inner, inner, 5);
    ctx.stroke();
  }

  private drawOneWayTile(
    ctx: CanvasRenderingContext2D,
    px: number,
    py: number,
    ts: number,
    dir: Direction,
    timeSec: number,
  ): void {
    const pad = ts * 0.1;
    const cx = px + ts * 0.5;
    const cy = py + ts * 0.5;

    // Subtle recessed directional track plate
    ctx.save();
    ctx.fillStyle = 'rgba(42, 58, 52, 0.13)';
    roundedRectPath(ctx, px + pad, py + pad, ts - pad * 2, ts - pad * 2, 6);
    ctx.fill();

    ctx.translate(cx, cy);
    ctx.rotate(dirToAngle(dir));

    // Two crisp inlaid chevrons with gentle forward flow pulse
    const offsets = [-ts * 0.13, ts * 0.11];
    const halfH = ts * 0.21;
    const tipDx = ts * 0.13;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2.2, ts * 0.08);

    offsets.forEach((ox, idx) => {
      const pulse = 0.55 + 0.45 * Math.sin(timeSec * 3.4 - idx * 1.3);
      ctx.strokeStyle = `rgba(48, 86, 82, ${0.42 + pulse * 0.36})`;
      ctx.beginPath();
      ctx.moveTo(ox - tipDx * 0.55, -halfH);
      ctx.lineTo(ox + tipDx * 0.65, 0);
      ctx.lineTo(ox - tipDx * 0.55, halfH);
      ctx.stroke();
    });

    ctx.restore();
  }

  private drawTurnstileFloorHints(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    m: BoardMetrics,
  ): void {
    const { tileSize: ts, offsetX: ox, offsetY: oy } = m;
    for (const t of state.turnstiles) {
      const cx = ox + (t.pivot.x + 0.5) * ts;
      const cy = oy + (t.pivot.y + 0.5) * ts;
      const linkPal =
        t.linkGroup !== undefined
          ? LINK_GROUP_PALETTES[(t.linkGroup - 1) % LINK_GROUP_PALETTES.length]
          : null;
      ctx.save();
      ctx.strokeStyle = linkPal ? linkPal.ring : 'rgba(70, 56, 40, 0.16)';
      ctx.lineWidth = Math.max(1.5, ts * (linkPal ? 0.055 : 0.04));
      ctx.setLineDash([ts * 0.14, ts * 0.14]);
      ctx.beginPath();
      ctx.arc(cx, cy, ts * 0.96, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawDroppingBlocks(
    ctx: CanvasRenderingContext2D,
    m: BoardMetrics,
    now: number,
  ): void {
    const { tileSize: ts, offsetX: ox, offsetY: oy } = m;
    for (let i = this.droppingBlocks.length - 1; i >= 0; i--) {
      const anim = this.droppingBlocks[i];
      const rawT = (now - anim.start) / anim.duration;
      if (rawT >= 1) {
        this.droppingBlocks.splice(i, 1);
        continue;
      }
      const t = easeOutCubic(rawT);
      const palette = this.theme.blocks[anim.colorIndex % this.theme.blocks.length];
      const sinkY = t * m.depth * 0.9;
      const scale = 1 - t * 0.08;

      ctx.save();
      ctx.globalAlpha = 1 - t * 0.65;
      for (const c of anim.cells) {
        const cx = ox + (c.x + 0.5) * ts;
        const cy = oy + (c.y + 0.5) * ts + sinkY;
        const w = ts * 0.88 * scale;
        ctx.fillStyle = palette.top;
        roundedRectPath(ctx, cx - w * 0.5, cy - w * 0.5, w, w, 5);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawSproutLeaves(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    ts: number,
    leafColor: string,
    highlightColor: string,
    wave: number,
  ): void {
    const len = ts * 0.24;
    const wid = ts * 0.11;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.62 + wave);
    ctx.fillStyle = leafColor;
    ctx.beginPath();
    ctx.ellipse(-len * 0.45, -len * 0.15, len * 0.52, wid, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = highlightColor;
    ctx.beginPath();
    ctx.ellipse(-len * 0.48, -len * 0.2, len * 0.28, wid * 0.45, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(0.58 - wave);
    ctx.fillStyle = leafColor;
    ctx.beginPath();
    ctx.ellipse(len * 0.45, -len * 0.15, len * 0.52, wid, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = highlightColor;
    ctx.beginPath();
    ctx.ellipse(len * 0.42, -len * 0.2, len * 0.28, wid * 0.45, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawSproutFace(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    ts: number,
    player: Player,
    timeSec: number,
  ): void {
    const d = DIR_DELTA[player.facing];
    const lookX = d.x * ts * 0.08;
    const lookY = d.y * ts * 0.06;
    const eyeSpread = ts * 0.125;
    const eyeY = cy + ts * 0.01 + lookY;
    const eyeR = Math.max(2, ts * 0.056);

    const blinkCycle = (timeSec + player.id * 1.9) % 4.3;
    const blinking = blinkCycle > 4.16;

    ctx.fillStyle = '#1f1a18';
    for (const side of [-1, 1]) {
      const ex = cx + side * eyeSpread + lookX;
      if (blinking) {
        ctx.fillRect(ex - eyeR, eyeY - 1, eyeR * 2, 2);
      } else {
        ctx.beginPath();
        ctx.arc(ex, eyeY, eyeR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex - eyeR * 0.3, eyeY - eyeR * 0.32, Math.max(1, eyeR * 0.36), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1f1a18';
      }
    }

    ctx.strokeStyle = 'rgba(35, 22, 18, 0.65)';
    ctx.lineWidth = Math.max(1.2, ts * 0.032);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx + lookX * 0.9, eyeY + ts * 0.065, ts * 0.055, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }

  private drawEditorOverlay(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    m: BoardMetrics,
    overlay: EditorOverlay,
  ): void {
    const { tileSize: ts, offsetX: ox, offsetY: oy } = m;

    if (overlay.showGridLines) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= state.width; x++) {
        ctx.beginPath();
        ctx.moveTo(ox + x * ts, oy);
        ctx.lineTo(ox + x * ts, oy + m.boardH);
        ctx.stroke();
      }
      for (let y = 0; y <= state.height; y++) {
        ctx.beginPath();
        ctx.moveTo(ox, oy + y * ts);
        ctx.lineTo(ox + m.boardW, oy + y * ts);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (overlay.dragCells && overlay.dragCells.length > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 214, 102, 0.28)';
      ctx.strokeStyle = 'rgba(255, 214, 102, 0.9)';
      ctx.lineWidth = 2;
      for (const c of overlay.dragCells) {
        ctx.fillRect(ox + c.x * ts + 2, oy + c.y * ts + 2, ts - 4, ts - 4);
        ctx.strokeRect(ox + c.x * ts + 2, oy + c.y * ts + 2, ts - 4, ts - 4);
      }
      ctx.restore();
    }

    if (overlay.hoverCell) {
      const { x, y } = overlay.hoverCell;
      if (x >= 0 && x < state.width && y >= 0 && y < state.height) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 2.5;
        roundedRectPath(ctx, ox + x * ts + 2, oy + y * ts + 2, ts - 4, ts - 4, 5);
        ctx.stroke();
        ctx.restore();
      }
    }
  }
}
