import { StarRating } from '../engine/scoring.ts';
import {
  DIR_DELTA,
  Direction,
  GameState,
  MoveEvent,
  Player,
  Pos,
} from '../engine/types.ts';
import { ParticleSystem } from './particles.ts';
import { WorldTheme } from './themes.ts';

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

export interface DepthRenderItem {
  sortY: number;
  tie: number;
  draw: () => void;
}

export interface PlayerVisual {
  player: Player;
  idx: number;
  isActive: boolean;
  gx: number;
  gy: number;
  hop: number;
  squash: number;
  idleBob: number;
}

export interface DroppingBlockAnim {
  cells: readonly Pos[];
  colorIndex: number;
  start: number;
  duration: number;
}

export interface ClearStarsAnim {
  stars: StarRating;
  start: number;
  duration: number;
}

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

interface TurnstileAnim {
  fromAngleOffset: number;
  start: number;
  duration: number;
}

export function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

export function easeOutBack(t: number): number {
  const c1 = 1.4;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

export function dirToAngle(dir: Direction): number {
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

export function roundedRectPath(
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

function cellCenterPx(pos: Pos, m: BoardMetrics): { x: number; y: number } {
  return {
    x: m.offsetX + (pos.x + 0.5) * m.tileSize,
    y: m.offsetY + (pos.y + 0.5) * m.tileSize,
  };
}

export class AnimationController {
  readonly particles = new ParticleSystem();
  readonly droppingBlocks: DroppingBlockAnim[] = [];
  clearStars: ClearStarsAnim | null = null;

  private playerAnims = new Map<number, PlayerAnim>();
  private bumpAnims = new Map<number, BumpAnim>();
  private blockAnims = new Map<string, BlockAnim>();
  private turnstileAnims = new Map<string, TurnstileAnim>();

  clear(): void {
    this.playerAnims.clear();
    this.bumpAnims.clear();
    this.blockAnims.clear();
    this.droppingBlocks.length = 0;
    this.turnstileAnims.clear();
    this.clearStars = null;
    this.particles.clear();
  }

  triggerClearStars(stars: StarRating, m: BoardMetrics): void {
    const now = performance.now();
    this.clearStars = {
      stars,
      start: now,
      duration: 920,
    };
    const cx = m.offsetX + m.boardW * 0.5;
    const cy = m.offsetY + m.boardH * 0.42;
    this.particles.spawnCelebrate(cx, cy, 18 + stars * 10);
  }

  triggerEvents(
    events: readonly MoveEvent[],
    m: BoardMetrics,
    theme: WorldTheme,
    prevState?: GameState,
  ): void {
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
              const px = cellCenterPx(gt, m);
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
          const px = cellCenterPx(mid, m);
          this.particles.spawnDust(px.x, px.y + m.tileSize * 0.25, 6);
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
            const px = cellCenterPx(c, m);
            this.particles.spawnSplash(
              px.x,
              px.y,
              theme.pitShimmer.replace(/[\d.]+\)$/, '0.9)'),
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
          const px = cellCenterPx(ev.pivot, m);
          this.particles.spawnDust(px.x, px.y, 5);
          break;
        }
        case 'player_exit': {
          const px = cellCenterPx(ev.pos, m);
          this.particles.spawnCelebrate(px.x, px.y, 20);
          break;
        }
        case 'level_won': {
          const cx = m.offsetX + m.boardW * 0.5;
          const cy = m.offsetY + m.boardH * 0.45;
          this.particles.spawnCelebrate(cx, cy, 40);
          break;
        }
        default:
          break;
      }
    }
  }

  computeBlockOffsets(state: GameState, now: number): Map<string, { dx: number; dy: number }> {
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

  computeTurnstileOffsets(state: GameState, now: number): Map<string, number> {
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

  computePlayerVisuals(
    state: GameState,
    m: BoardMetrics,
    now: number,
    timeSec: number,
  ): PlayerVisual[] {
    const ts = m.tileSize;
    const out: PlayerVisual[] = [];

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
}
