import fs from 'node:fs';
import path from 'node:path';
import {
  analyzeLevel,
  hasOptionalMechanismBypass,
  PuzzleAnalysis,
} from '../src/engine/analyzer.ts';
import { parseLevel, serializeStateToLevel, sortDirections } from '../src/engine/parser.ts';
import { applyMove, tileAt } from '../src/engine/rules.ts';
import { solveLevel } from '../src/engine/solver.ts';
import {
  DIR_DELTA,
  Direction,
  DIRECTIONS,
  GameState,
  LevelDef,
  Pos,
  rotateDir,
  TileType,
  TurnstileDef,
} from '../src/engine/types.ts';

type PackId = 'gears' | 'oneway' | 'master';
type SizeTier = 'compact' | 'tall' | 'wide';

interface PackConfig {
  readonly id: PackId;
  readonly worldId: number;
  readonly worldName: string;
  readonly fileName: string;
  readonly exportName: string;
  readonly targetCount: number;
  readonly minMoves: number;
  readonly maxMoves: number;
  readonly iterations: number;
  readonly seed: number;
  readonly names: readonly string[];
}

const PACKS: readonly PackConfig[] = [
  {
    id: 'gears',
    worldId: 5,
    worldName: 'Geared Mechanisms',
    fileName: 'gears.ts',
    exportName: 'GENERATED_GEARS_LEVELS',
    targetCount: 12,
    minMoves: 10,
    maxMoves: 46,
    iterations: 4800,
    seed: 314265,
    names: [
      'Coupled Shaft',
      'Teal Twin',
      'Remote Latch',
      'Gearbox Lock',
      'Pinion Gate',
      'Sync Gallery',
      'Vertical Drive',
      'Twin Spindle',
      'Countershaft',
      'Clockwork Tower',
      'Meshed Sanctum',
      'Grand Clockwork',
    ],
  },
  {
    id: 'oneway',
    worldId: 6,
    worldName: 'One-Way Currents',
    fileName: 'oneway.ts',
    exportName: 'GENERATED_ONEWAY_LEVELS',
    targetCount: 12,
    minMoves: 10,
    maxMoves: 46,
    iterations: 78000,
    seed: 271888,
    names: [
      'Slipstream',
      'Diode Gate',
      'No Return',
      'Check Valve',
      'Eddy Loop',
      'Tide Switch',
      'Valve Court',
      'Crossflow',
      'Sluice Tower',
      'Ring Current',
      'Lock Cascade',
      'Current Citadel',
    ],
  },
  {
    id: 'master',
    worldId: 7,
    worldName: 'Deep Vault',
    fileName: 'master.ts',
    exportName: 'GENERATED_MASTER_LEVELS',
    targetCount: 12,
    minMoves: 14,
    maxMoves: 50,
    iterations: 9500,
    seed: 161899,
    names: [
      'Split Valve',
      'Twin Current',
      'Relay Shaft',
      'Mirror Lock',
      'Tandem Bay',
      'Crosswind Hall',
      'Dual Drive',
      'Vertical Relay',
      'Inner Sanctum',
      'Vault Cascade',
      'Obsidian Gears',
      'Vault Citadel',
    ],
  },
];

class Rng {
  private a: number;
  constructor(seed: number) {
    this.a = seed >>> 0;
  }
  next(): number {
    this.a |= 0;
    this.a = (this.a + 0x6d2b79f5) | 0;
    let t = Math.imul(this.a ^ (this.a >>> 15), 1 | this.a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(min: number, maxInclusive: number): number {
    return min + Math.floor(this.next() * (maxInclusive - min + 1));
  }
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
}

const ARM_SHAPES: readonly (readonly Direction[])[] = [
  ['N'],
  ['E'],
  ['S'],
  ['W'],
  ['N', 'S'],
  ['E', 'W'],
  ['N', 'E'],
  ['E', 'S'],
  ['S', 'W'],
  ['W', 'N'],
  ['N', 'E', 'S'],
  ['E', 'S', 'W'],
  ['S', 'W', 'N'],
  ['W', 'N', 'E'],
  ['N', 'E', 'S', 'W'],
];

const ONEWAY_CHARS: readonly string[] = ['^', '>', 'v', '<'];
const CHAR_TO_DIR: Record<string, Direction> = { '^': 'N', '>': 'E', v: 'S', '<': 'W' };

function cloneGrid(grid: readonly string[]): string[][] {
  return grid.map((r) => r.split(''));
}

function gridToStrings(chars: string[][]): string[] {
  return chars.map((r) => r.join(''));
}

function classifySizeTier(level: LevelDef): SizeTier {
  const w = level.grid[0].length;
  const h = level.grid.length;
  if (h >= 8) return 'tall';
  if (w >= 11 && h >= 7) return 'wide';
  return 'compact';
}

function isFreeForEntity(
  g: string[][],
  x: number,
  y: number,
  turnstiles: readonly TurnstileDef[],
): boolean {
  const ch = g[y]?.[x];
  if (ch !== '.') return false;
  for (const t of turnstiles) {
    if (t.x === x && t.y === y) return false;
    for (const a of t.arms) {
      const d = DIR_DELTA[a];
      if (t.x + d.x === x && t.y + d.y === y) return false;
    }
  }
  return true;
}

function isSensibleArrowSpot(g: string[][], x: number, y: number, arrowChar: string): boolean {
  const dir = CHAR_TO_DIR[arrowChar];
  if (!dir) return false;
  const d = DIR_DELTA[dir];
  const prev = g[y - d.y]?.[x - d.x];
  const next = g[y + d.y]?.[x + d.x];
  if (!prev || !next) return false;
  return prev !== '#' && next !== '#';
}

/**
 * Rich architectural room skeletons across compact, tall portrait-friendly (9x8..11x9),
 * and wide multi-chamber (11x7..13x7) layouts.
 */
function makeRoomSkeleton(
  rng: Rng,
  w: number,
  h: number,
  tier: SizeTier,
  pack: PackConfig,
): string[][] {
  const g: string[][] = [];
  for (let y = 0; y < h; y++) {
    const row: string[] = [];
    for (let x = 0; x < w; x++) {
      row.push(x === 0 || y === 0 || x === w - 1 || y === h - 1 ? '#' : '.');
    }
    g.push(row);
  }

  // 1. Tall / Square Portrait-Friendly Architectural Templates (9x8, 10x8, 10x9, 11x9)
  if (tier === 'tall') {
    const macro = rng.int(0, 2);
    if (macro === 0) {
      // 3-Tier Vertical Tower (Top | Middle | Bottom chambers)
      const r1 = Math.floor(h / 3);
      const r2 = h - 1 - r1;
      for (let x = 1; x < w - 1; x++) {
        g[r1][x] = '#';
        g[r2][x] = '#';
      }
      if (pack.id === 'gears' || (pack.id === 'master' && rng.chance(0.5))) {
        // Carve centered turnstile bays straddling the horizontal walls
        const midX = Math.floor(w / 2);
        for (let dx = -1; dx <= 1; dx++) {
          g[r1][midX + dx] = '.';
          g[r2][midX + dx] = '.';
        }
      } else {
        g[r1][1] = '.';
        g[r1][w - 2] = '.';
        g[r2][1] = '.';
        g[r2][w - 2] = '.';
      }
      return g;
    } else if (macro === 1) {
      // Concentric Courtyard Ring (outer loop surrounding a symmetric inner sanctum)
      const rx1 = 2;
      const rx2 = w - 3;
      const ry1 = 2;
      const ry2 = h - 3;
      for (let x = rx1; x <= rx2; x++) {
        g[ry1][x] = '#';
        g[ry2][x] = '#';
      }
      for (let y = ry1; y <= ry2; y++) {
        g[y][rx1] = '#';
        g[y][rx2] = '#';
      }
      // Symmetric N/S or W/E portals into the inner sanctum
      const midX = Math.floor(w / 2);
      const midY = Math.floor(h / 2);
      g[ry1][midX] = '.';
      g[ry2][midX] = '.';
      g[midY][rx1] = '.';
      g[midY][rx2] = '.';
      return g;
    } else {
      // 4-Quadrant Symmetric Cross Courtyard (tall edition)
      const midX = Math.floor(w / 2);
      const midY = Math.floor(h / 2);
      for (let y = 1; y < h - 1; y++) g[y][midX] = '#';
      for (let x = 1; x < w - 1; x++) g[midY][x] = '#';
      g[1][midX] = '.';
      g[h - 2][midX] = '.';
      g[midY][1] = '.';
      g[midY][w - 2] = '.';
      return g;
    }
  }

  // 2. Wide Multi-Chamber Templates (11x7, 12x7, 13x7)
  if (tier === 'wide') {
    const macro = rng.int(0, 2);
    if (macro === 0) {
      // 3-Chamber symmetric gallery (West | Center | East)
      const d1 = Math.floor(w / 3);
      const d2 = w - 1 - d1;
      for (let y = 1; y < h - 1; y++) {
        g[y][d1] = '#';
        g[y][d2] = '#';
      }
      if (pack.id === 'gears') {
        const midY = Math.floor(h / 2);
        for (let dy = -1; dy <= 1; dy++) {
          g[midY + dy][d1] = '.';
          g[midY + dy][d2] = '.';
        }
      } else {
        g[1][d1] = '.';
        g[h - 2][d1] = '.';
        g[1][d2] = '.';
        g[h - 2][d2] = '.';
      }
      return g;
    } else if (macro === 1) {
      // 4-Quadrant courtyard
      const midX = Math.floor(w / 2);
      const midY = Math.floor(h / 2);
      for (let y = 1; y < h - 1; y++) g[y][midX] = '#';
      for (let x = 1; x < w - 1; x++) g[midY][x] = '#';
      g[1][midX] = '.';
      g[h - 2][midX] = '.';
      g[midY][2] = '.';
      g[midY][w - 3] = '.';
      return g;
    } else {
      // Twin-bay symmetric fortress
      const midX = Math.floor(w / 2);
      for (let y = 2; y < h - 2; y++) g[y][midX] = '#';
      g[2][2] = '#';
      g[2][w - 3] = '#';
      g[h - 3][2] = '#';
      g[h - 3][w - 3] = '#';
      return g;
    }
  }

  // 3. Compact Templates (9x5, 10x5, 9x6, 10x6)
  if (pack.id === 'oneway') {
    const template = rng.int(0, 2);
    if (template === 0) {
      const midX = Math.floor(w / 2);
      for (let y = 1; y < h - 1; y++) g[y][midX] = '#';
      g[1][midX] = '.';
      g[h - 2][midX] = '.';
    } else if (template === 1 && h >= 6) {
      const midY = Math.floor(h / 2);
      for (let x = 1; x < w - 1; x++) g[midY][x] = '#';
      const gx = rng.int(1, 2);
      g[midY][gx] = '.';
      g[midY][w - 1 - gx] = '.';
    } else {
      const cx = Math.floor(w / 2);
      const cy = Math.floor(h / 2);
      g[cy][cx] = '#';
      if (w >= 9) g[cy][w - 1 - cx] = '#';
      if (h >= 6) {
        g[cy - 1][cx] = '#';
        if (w >= 9) g[cy - 1][w - 1 - cx] = '#';
      }
    }
    return g;
  }

  if (pack.id === 'gears') {
    const template = rng.int(0, 2);
    if (template === 0) {
      if (h === 5 && rng.chance(0.45)) {
        const cx = rng.pick([2, Math.floor(w / 2)]);
        g[1][cx] = '#';
        if (rng.chance(0.5)) g[h - 2][w - 1 - cx] = '#';
      }
    } else if (template === 1 && h >= 6) {
      g[h - 2][w - 2] = '#';
      g[h - 2][w - 3] = '#';
      g[h - 2][1] = '#';
      g[h - 2][2] = '#';
    } else {
      const midX = Math.floor(w / 2);
      g[1][midX] = '#';
      g[h - 2][midX] = '#';
    }
    return g;
  }

  const style = rng.int(0, 2);
  if (style === 0) {
    const midX = Math.floor(w / 2);
    g[1][midX] = '#';
    g[h - 2][midX] = '#';
  } else if (style === 1 && h >= 6) {
    const midY = Math.floor(h / 2);
    for (let x = 2; x < w - 2; x++) {
      if (x !== Math.floor(w / 2)) g[midY][x] = rng.chance(0.5) ? '#' : '.';
    }
  } else {
    g[h - 2][1] = '#';
    g[h - 2][w - 2] = '#';
  }
  return g;
}

function findPinchCells(
  g: string[][],
  turnstiles: readonly TurnstileDef[],
): Array<{ x: number; y: number; preferred: string[] }> {
  const h = g.length;
  const w = g[0].length;
  const isSolid = (x: number, y: number): boolean =>
    x < 0 || x >= w || y < 0 || y >= h || g[y][x] === '#' || g[y][x] === '~';

  const result: Array<{ x: number; y: number; preferred: string[] }> = [];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (!isFreeForEntity(g, x, y, turnstiles)) continue;
      const horizPinch =
        isSolid(x, y - 1) && isSolid(x, y + 1) && !isSolid(x - 1, y) && !isSolid(x + 1, y);
      const vertPinch =
        isSolid(x - 1, y) && isSolid(x + 1, y) && !isSolid(x, y - 1) && !isSolid(x, y + 1);
      if (horizPinch) result.push({ x, y, preferred: ['>', '<'] });
      else if (vertPinch) result.push({ x, y, preferred: ['^', 'v'] });
    }
  }
  return result;
}

function generateSeedCandidate(rng: Rng, pack: PackConfig): LevelDef | null {
  const tierRoll = rng.next();
  const tier: SizeTier = tierRoll < 0.34 ? 'compact' : tierRoll < 0.67 ? 'tall' : 'wide';

  const sizes: readonly [number, number][] =
    tier === 'tall'
      ? [
          [9, 8],
          [10, 8],
          [10, 9],
          [11, 8],
          [11, 9],
        ]
      : tier === 'wide'
        ? [
            [11, 7],
            [12, 7],
            [13, 7],
          ]
        : [
            [9, 5],
            [10, 5],
            [9, 6],
            [10, 6],
          ];
  const [w, h] = rng.pick(sizes);
  const g = makeRoomSkeleton(rng, w, h, tier, pack);
  const turnstiles: TurnstileDef[] = [];

  // Place Exit cleanly
  const loopExit = pack.id === 'oneway' && rng.chance(0.32);
  const tallExit = tier === 'tall' && rng.chance(0.5);
  const exitX = loopExit ? 1 : tallExit ? Math.floor(w / 2) : w - 2;
  const exitY = loopExit ? h - 2 : tallExit ? h - 2 : rng.chance(0.55) ? 1 : rng.int(1, h - 2);
  g[exitY][exitX] = 'E';
  if (!loopExit && !tallExit && g[exitY][exitX - 1] === '#') g[exitY][exitX - 1] = '.';
  if (loopExit && g[exitY][exitX + 1] === '#') g[exitY][exitX + 1] = '.';
  if (tallExit && g[exitY - 1][exitX] === '#') g[exitY - 1][exitX] = '.';

  const tryPlaceTurnstile = (
    px: number,
    py: number,
    arms: readonly Direction[],
    linkGroup?: number,
  ): boolean => {
    if (px < 2 || px > w - 3 || py < 2 || py > h - 3) return false;
    if (g[py][px] === 'E' || g[py][px] === '1' || g[py][px] === '2') return false;
    if (turnstiles.some((t) => Math.abs(t.x - px) <= 1 && Math.abs(t.y - py) <= 1)) return false;

    for (const a of arms) {
      const ax = px + DIR_DELTA[a].x;
      const ay = py + DIR_DELTA[a].y;
      if (g[ay][ax] === '#' || g[ay][ax] === 'E') return false;
      if (
        turnstiles.some(
          (t) =>
            (t.x === ax && t.y === ay) ||
            t.arms.some((ta) => t.x + DIR_DELTA[ta].x === ax && t.y + DIR_DELTA[ta].y === ay),
        )
      ) {
        return false;
      }
    }

    g[py][px] = '*';
    turnstiles.push({
      x: px,
      y: py,
      arms: sortDirections(arms),
      ...(linkGroup !== undefined ? { linkGroup } : {}),
    });
    return true;
  };

  if (pack.id === 'gears') {
    const dualGroups = tier !== 'compact' && rng.chance(0.4);
    if (tier === 'tall') {
      const midX = Math.floor(w / 2);
      const r1 = Math.floor(h / 3);
      const r2 = h - 1 - r1;
      if (dualGroups) {
        // Dual gear groups (Group 1 Teal + Group 2 Violet) in 4 symmetric quadrants!
        g[2][2] = '.';
        g[2][w - 3] = '.';
        g[h - 3][2] = '.';
        g[h - 3][w - 3] = '.';
        tryPlaceTurnstile(2, 2, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
        tryPlaceTurnstile(w - 3, h - 3, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
        tryPlaceTurnstile(w - 3, 2, rng.pick(ARM_SHAPES.slice(0, 14)), 2);
        tryPlaceTurnstile(2, h - 3, rng.pick(ARM_SHAPES.slice(0, 14)), 2);
      } else {
        // Vertical pair aligned with horizontal tower dividers
        g[r1][midX] = '.';
        g[r2][midX] = '.';
        tryPlaceTurnstile(midX, r1, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
        tryPlaceTurnstile(midX, r2, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
      }
    } else if (tier === 'wide') {
      const py = Math.floor(h / 2);
      const p1x = Math.floor(w / 3);
      const p2x = w - 1 - p1x;
      if (dualGroups) {
        g[2][p1x] = '.';
        g[h - 3][p2x] = '.';
        g[h - 3][p1x] = '.';
        g[2][p2x] = '.';
        tryPlaceTurnstile(p1x, 2, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
        tryPlaceTurnstile(p2x, h - 3, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
        tryPlaceTurnstile(p1x, h - 3, rng.pick(ARM_SHAPES.slice(0, 14)), 2);
        tryPlaceTurnstile(p2x, 2, rng.pick(ARM_SHAPES.slice(0, 14)), 2);
      } else {
        g[py][p1x] = '.';
        g[py][p2x] = '.';
        tryPlaceTurnstile(p1x, py, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
        tryPlaceTurnstile(p2x, py, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
      }
    } else {
      const py = h === 5 ? 2 : Math.floor(h / 2);
      const layout = rng.int(0, 2);
      const p1x = layout === 0 ? Math.floor(w / 2) - 1 : layout === 1 ? 2 : 3;
      const p2x = layout === 0 ? p1x + 2 : layout === 1 ? w - 3 : Math.min(w - 3, 6);
      g[py][p1x] = '.';
      g[py][p2x] = '.';
      tryPlaceTurnstile(p1x, py, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
      tryPlaceTurnstile(p2x, py, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
    }
  } else if (pack.id === 'oneway') {
    const tsCount = rng.int(1, 2);
    for (let i = 0; i < tsCount; i++) {
      const px =
        i === 0
          ? rng.int(2, Math.max(2, Math.floor(w / 2) - 1))
          : rng.int(Math.min(w - 3, Math.floor(w / 2) + 1), w - 3);
      const py = h === 5 ? 2 : rng.int(2, h - 3);
      if (g[py][px] === '.') {
        tryPlaceTurnstile(px, py, rng.pick(ARM_SHAPES.slice(4, 14)));
      }
    }
  } else {
    // Master pack: supports single linked pair OR dual Teal + Violet gear pairs on large/tall boards!
    const dualGroups = tier !== 'compact' && rng.chance(0.35);
    if (dualGroups) {
      g[2][2] = '.';
      g[h - 3][w - 3] = '.';
      g[2][w - 3] = '.';
      g[h - 3][2] = '.';
      tryPlaceTurnstile(2, 2, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
      tryPlaceTurnstile(w - 3, h - 3, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
      tryPlaceTurnstile(w - 3, 2, rng.pick(ARM_SHAPES.slice(0, 14)), 2);
      tryPlaceTurnstile(2, h - 3, rng.pick(ARM_SHAPES.slice(0, 14)), 2);
    } else if (tier === 'tall') {
      const midX = Math.floor(w / 2);
      const r1 = Math.floor(h / 3);
      const r2 = h - 1 - r1;
      g[r1][midX] = '.';
      g[r2][midX] = '.';
      tryPlaceTurnstile(midX, r1, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
      tryPlaceTurnstile(midX, r2, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
    } else {
      const py = h === 5 ? 2 : Math.floor(h / 2);
      const p1x = rng.int(2, Math.max(2, Math.floor(w / 2) - 1));
      const p2x = rng.chance(0.55) ? p1x + 2 : Math.min(w - 3, w - 1 - p1x);
      g[py][p1x] = '.';
      g[py][p2x] = '.';
      tryPlaceTurnstile(p1x, py, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
      tryPlaceTurnstile(p2x, py, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
    }
  }

  // Pit + matching block placement
  const wantBlocks = pack.id === 'gears' ? rng.chance(0.55) : rng.chance(0.8);
  const blockLetters = ['A', 'B'];
  let bIdx = 0;

  if (wantBlocks) {
    const useBeam = rng.chance(0.38);
    if (useBeam && exitX >= 4) {
      const pitY = exitY;
      const pitX = exitX - 2;
      if (
        pitX >= 2 &&
        isFreeForEntity(g, pitX, pitY, turnstiles) &&
        isFreeForEntity(g, pitX + 1, pitY, turnstiles)
      ) {
        g[pitY][pitX] = '~';
        g[pitY][pitX + 1] = '~';
        for (let tries = 0; tries < 25; tries++) {
          const bx = rng.int(1, w - 4);
          const by = rng.int(1, h - 2);
          if (
            isFreeForEntity(g, bx, by, turnstiles) &&
            isFreeForEntity(g, bx + 1, by, turnstiles)
          ) {
            const letter = blockLetters[bIdx++];
            g[by][bx] = letter;
            g[by][bx + 1] = letter;
            break;
          }
        }
      }
    } else {
      const pitCount = rng.int(1, 2);
      for (let p = 0; p < pitCount && bIdx < blockLetters.length; p++) {
        const px = p === 0 && !loopExit && rng.chance(0.7) ? Math.max(1, exitX - 1) : rng.int(2, w - 3);
        const py = p === 0 && rng.chance(0.7) ? exitY : rng.int(1, h - 2);
        if (!isFreeForEntity(g, px, py, turnstiles)) continue;
        g[py][px] = '~';
        for (let tries = 0; tries < 25; tries++) {
          const bx = rng.int(1, w - 3);
          const by = rng.int(1, h - 2);
          if (isFreeForEntity(g, bx, by, turnstiles)) {
            g[by][bx] = blockLetters[bIdx++];
            break;
          }
        }
      }
    }
  }

  // Place sensible one-way valves in pinch cells
  if (pack.id === 'oneway' || (pack.id === 'master' && rng.chance(0.7))) {
    const pinches = findPinchCells(g, turnstiles);
    let placedArrows = 0;
    if (pinches.length >= 2 && rng.chance(0.75)) {
      const a = pinches[0];
      const b = pinches[1];
      const dirA = rng.pick(a.preferred);
      const dirB =
        b.preferred.length === 2
          ? b.preferred.find((c) => c !== dirA) ?? rng.pick(b.preferred)
          : rng.pick(b.preferred);
      if (isSensibleArrowSpot(g, a.x, a.y, dirA)) {
        g[a.y][a.x] = dirA;
        placedArrows++;
      }
      if (isSensibleArrowSpot(g, b.x, b.y, dirB)) {
        g[b.y][b.x] = dirB;
        placedArrows++;
      }
    } else {
      for (const pinch of pinches) {
        if (placedArrows >= 2) break;
        const ch = rng.pick(pinch.preferred);
        if (isSensibleArrowSpot(g, pinch.x, pinch.y, ch)) {
          g[pinch.y][pinch.x] = ch;
          placedArrows++;
        }
      }
    }
    const targetArrows = pack.id === 'oneway' ? rng.int(1, 3) : 1;
    for (let tries = 0; tries < 20 && placedArrows < targetArrows; tries++) {
      const ax = rng.int(2, w - 3);
      const ay = rng.int(1, h - 2);
      const ch = rng.pick(ONEWAY_CHARS);
      if (g[ay][ax] === '.' && isSensibleArrowSpot(g, ax, ay, ch)) {
        g[ay][ax] = ch;
        placedArrows++;
      }
    }
  }

  // Place Player 1
  let placedP1 = false;
  for (let tries = 0; tries < 30; tries++) {
    const px = tier === 'tall' ? rng.int(1, w - 2) : rng.int(1, Math.min(3, w - 3));
    const py = tier === 'tall' ? rng.int(1, 2) : rng.int(1, h - 2);
    if (isFreeForEntity(g, px, py, turnstiles)) {
      g[py][px] = '1';
      placedP1 = true;
      break;
    }
  }
  if (!placedP1) return null;

  // Place Player 2 in Master pack
  if (pack.id === 'master') {
    let placedP2 = false;
    for (let tries = 0; tries < 30; tries++) {
      const px = tier === 'tall' ? rng.int(1, w - 2) : rng.int(Math.floor(w / 2), w - 2);
      const py = tier === 'tall' ? rng.int(Math.floor(h / 2), h - 2) : rng.int(1, h - 2);
      if (isFreeForEntity(g, px, py, turnstiles)) {
        g[py][px] = '2';
        placedP2 = true;
        break;
      }
    }
    if (!placedP2) return null;
  }

  const level: LevelDef = {
    id: `gen-${pack.id}-seed`,
    world: pack.worldId,
    name: 'Seed',
    grid: gridToStrings(g),
    ...(turnstiles.length > 0 ? { turnstiles } : {}),
  };

  try {
    parseLevel(level);
    return level;
  } catch {
    return null;
  }
}

function mutateLevel(rng: Rng, base: LevelDef, pack: PackConfig): LevelDef | null {
  const g = cloneGrid(base.grid);
  const h = g.length;
  const w = g[0].length;
  const turnstiles: Array<{ x: number; y: number; arms: Direction[]; linkGroup?: number }> = (
    base.turnstiles ?? []
  ).map((t) => ({
    x: t.x,
    y: t.y,
    arms: [...t.arms],
    ...(t.linkGroup !== undefined ? { linkGroup: t.linkGroup } : {}),
  }));

  const op = rng.int(0, 7);

  if (op === 0 && turnstiles.length > 0) {
    const t = rng.pick(turnstiles);
    const nextArms = rng.chance(0.5)
      ? t.arms.map((a) => rotateDir(a, rng.chance(0.5) ? 1 : -1))
      : rng.pick(ARM_SHAPES);
    let ok = true;
    for (const a of nextArms) {
      const ax = t.x + DIR_DELTA[a].x;
      const ay = t.y + DIR_DELTA[a].y;
      if (ax <= 0 || ax >= w - 1 || ay <= 0 || ay >= h - 1) ok = false;
      else if (g[ay][ax] === '#' || g[ay][ax] === 'E' || g[ay][ax] === '1' || g[ay][ax] === '2') ok = false;
      else if (g[ay][ax] >= 'A' && g[ay][ax] <= 'Z') ok = false;
      else if (turnstiles.some((o) => o !== t && o.x === ax && o.y === ay)) ok = false;
    }
    if (!ok) return null;
    t.arms = sortDirections(nextArms);
  } else if (op === 1) {
    const x = rng.int(1, Math.floor(w / 2));
    const y = rng.int(1, h - 2);
    const mx = w - 1 - x;
    const toggle = (tx: number, ty: number, makeWall: boolean): void => {
      if (makeWall) {
        if (isFreeForEntity(g, tx, ty, turnstiles)) g[ty][tx] = '#';
      } else if (g[ty][tx] === '#') {
        g[ty][tx] = '.';
      }
    };
    const makeWall = g[y][x] === '.';
    toggle(x, y, makeWall);
    if (rng.chance(0.75) && mx !== x) {
      toggle(mx, y, makeWall);
    }
  } else if (op === 2 && (pack.id === 'oneway' || pack.id === 'master')) {
    const pinches = findPinchCells(g, turnstiles);
    if (pinches.length > 0 && rng.chance(0.6)) {
      const p = rng.pick(pinches);
      const ch = rng.pick(p.preferred);
      if (isSensibleArrowSpot(g, p.x, p.y, ch)) g[p.y][p.x] = ch;
    } else {
      const x = rng.int(1, w - 2);
      const y = rng.int(1, h - 2);
      const ch = g[y][x];
      if (ONEWAY_CHARS.includes(ch)) {
        const nextCh = rng.pick(ONEWAY_CHARS);
        g[y][x] = rng.chance(0.3) || !isSensibleArrowSpot(g, x, y, nextCh) ? '.' : nextCh;
      } else if (ch === '.') {
        const nextCh = rng.pick(ONEWAY_CHARS);
        if (isSensibleArrowSpot(g, x, y, nextCh)) g[y][x] = nextCh;
      }
    }
  } else if (op === 3) {
    const pid = pack.id === 'master' && rng.chance(0.5) ? '2' : '1';
    let px = -1;
    let py = -1;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        if (g[y][x] === pid) {
          px = x;
          py = y;
        }
      }
    }
    if (px < 0) return null;
    const dir = rng.pick(DIRECTIONS);
    const nx = px + DIR_DELTA[dir].x;
    const ny = py + DIR_DELTA[dir].y;
    if (nx >= 1 && nx < w - 1 && ny >= 1 && ny < h - 1 && isFreeForEntity(g, nx, ny, turnstiles)) {
      g[py][px] = '.';
      g[ny][nx] = pid;
    }
  } else if (op === 4) {
    const x = rng.int(1, w - 2);
    const y = rng.int(1, h - 2);
    if (g[y][x] === '~') g[y][x] = '.';
    else if (isFreeForEntity(g, x, y, turnstiles)) g[y][x] = '~';
  } else if (op === 5) {
    const blocksPresent = new Set<string>();
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        if (g[y][x] >= 'A' && g[y][x] <= 'Z' && g[y][x] !== 'E') {
          blocksPresent.add(g[y][x]);
        }
      }
    }
    if (blocksPresent.size > 0) {
      const targetId = rng.pick([...blocksPresent]);
      const cells: Pos[] = [];
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          if (g[y][x] === targetId) cells.push({ x, y });
        }
      }
      const d = DIR_DELTA[rng.pick(DIRECTIONS)];
      const nextCells = cells.map((c) => ({ x: c.x + d.x, y: c.y + d.y }));
      for (const c of cells) g[c.y][c.x] = '.';
      const canMove = nextCells.every(
        (nc) =>
          nc.x >= 1 &&
          nc.x < w - 1 &&
          nc.y >= 1 &&
          nc.y < h - 1 &&
          isFreeForEntity(g, nc.x, nc.y, turnstiles),
      );
      if (canMove) {
        for (const nc of nextCells) g[nc.y][nc.x] = targetId;
      } else {
        for (const c of cells) g[c.y][c.x] = targetId;
        return null;
      }
    }
  } else if (op === 6 && turnstiles.length > 0 && (pack.id === 'gears' || pack.id === 'master')) {
    const t = rng.pick(turnstiles);
    if (t.linkGroup === undefined) {
      t.linkGroup = turnstiles.length >= 4 && rng.chance(0.4) ? 2 : 1;
    } else if (turnstiles.filter((x) => x.linkGroup === t.linkGroup).length > 2) {
      delete t.linkGroup;
    }
  } else if (op === 7) {
    let ex = -1;
    let ey = -1;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        if (g[y][x] === 'E') {
          ex = x;
          ey = y;
        }
      }
    }
    if (ex < 0) return null;
    const ny = rng.int(1, h - 2);
    const nx = rng.chance(0.7) ? w - 2 : rng.int(w - 3, w - 2);
    if (isFreeForEntity(g, nx, ny, turnstiles)) {
      g[ey][ex] = '.';
      g[ny][nx] = 'E';
    }
  }

  const next: LevelDef = {
    ...base,
    grid: gridToStrings(g),
    ...(turnstiles.length > 0 ? { turnstiles } : {}),
  };

  try {
    parseLevel(next);
    return next;
  } catch {
    return null;
  }
}

function traceUsedCells(level: LevelDef): {
  crossedOneWays: Set<string>;
  activePits: Set<string>;
} {
  const crossedOneWays = new Set<string>();
  const activePits = new Set<string>();
  const solved = solveLevel(level, { maxStates: 45_000 });
  if (!solved.solvable || !solved.solution) return { crossedOneWays, activePits };

  let state = parseLevel(level);
  const markTurnstilePits = (st: GameState): void => {
    for (const t of st.turnstiles) {
      for (const a of t.arms) {
        const ax = t.pivot.x + DIR_DELTA[a].x;
        const ay = t.pivot.y + DIR_DELTA[a].y;
        if (tileAt(st, { x: ax, y: ay }) === 'pit') activePits.add(`${ax},${ay}`);
      }
    }
  };
  markTurnstilePits(state);

  for (const step of solved.solution) {
    const active =
      state.activePlayerIndex === step.playerIndex
        ? state
        : { ...state, activePlayerIndex: step.playerIndex };
    const res = applyMove(active, step.dir);
    for (const ev of res.events) {
      if (ev.type === 'player_move') {
        if (ev.glidedTiles) {
          for (const gt of ev.glidedTiles) crossedOneWays.add(`${gt.x},${gt.y}`);
        }
      } else if (ev.type === 'block_push') {
        if (ev.glidedTiles) {
          for (const gt of ev.glidedTiles) crossedOneWays.add(`${gt.x},${gt.y}`);
        }
        for (const c of ev.toCells) {
          if (tileAt(active, c) === 'pit') activePits.add(`${c.x},${c.y}`);
        }
      } else if (ev.type === 'block_drop') {
        for (const c of ev.cells) activePits.add(`${c.x},${c.y}`);
      } else if (ev.type === 'turnstile_rotate') {
        for (const a of ev.fromArms) {
          const nextA = rotateDir(a, ev.rotation);
          const corner = {
            x: ev.pivot.x + DIR_DELTA[a].x + DIR_DELTA[nextA].x,
            y: ev.pivot.y + DIR_DELTA[a].y + DIR_DELTA[nextA].y,
          };
          const dest = { x: ev.pivot.x + DIR_DELTA[nextA].x, y: ev.pivot.y + DIR_DELTA[nextA].y };
          if (tileAt(active, corner) === 'pit') activePits.add(`${corner.x},${corner.y}`);
          if (tileAt(active, dest) === 'pit') activePits.add(`${dest.x},${dest.y}`);
        }
      }
    }
    state = res.state;
  }

  return { crossedOneWays, activePits };
}

function sculptAndPrune(level: LevelDef, maxStates = 45_000): LevelDef {
  let current = level;
  let solved = solveLevel(current, { maxStates });
  if (!solved.solvable || solved.optimalMoves === null) return current;

  // 1. Remove unused blocks and turnstiles
  if (
    solved.diagnostics &&
    (solved.diagnostics.unusedBlocks.length > 0 || solved.diagnostics.unusedTurnstiles.length > 0)
  ) {
    const unusedB = new Set(solved.diagnostics.unusedBlocks);
    const unusedT = new Set(solved.diagnostics.unusedTurnstiles);
    const st = parseLevel(current);
    const prunedState: GameState = {
      ...st,
      blocks: st.blocks.filter((b) => !unusedB.has(b.id)),
      turnstiles: st.turnstiles.filter((t) => !unusedT.has(t.id)),
    };
    const groupCounts = new Map<number, number>();
    for (const t of prunedState.turnstiles) {
      if (t.linkGroup !== undefined) {
        groupCounts.set(t.linkGroup, (groupCounts.get(t.linkGroup) ?? 0) + 1);
      }
    }
    const cleanTurnstiles = prunedState.turnstiles.map((t) =>
      t.linkGroup !== undefined && (groupCounts.get(t.linkGroup) ?? 0) < 2
        ? { id: t.id, pivot: t.pivot, arms: t.arms }
        : t,
    );
    const candidate = serializeStateToLevel(
      { ...prunedState, turnstiles: cleanTurnstiles },
      { id: current.id, world: current.world, name: current.name },
    );
    const check = solveLevel(candidate, { maxStates });
    if (check.solvable && check.optimalMoves !== null) {
      current = candidate;
      solved = check;
    }
  }

  // 2. Two-Sided One-Way Arrow Pruning
  {
    const g = cloneGrid(current.grid);
    const { crossedOneWays } = traceUsedCells(current);

    for (let y = 1; y < g.length - 1; y++) {
      for (let x = 1; x < g[0].length - 1; x++) {
        const ch = g[y][x];
        if (!ONEWAY_CHARS.includes(ch)) continue;
        const curMoves = solved.optimalMoves ?? 0;

        const isCrossed = crossedOneWays.has(`${x},${y}`);
        const sensible = isSensibleArrowSpot(g, x, y, ch);

        g[y][x] = '.';
        const asFloor = solveLevel({ ...current, grid: gridToStrings(g) }, { maxStates: 20_000 });
        if (asFloor.solvable && asFloor.optimalMoves !== null && asFloor.optimalMoves >= curMoves) {
          current = { ...current, grid: gridToStrings(g) };
          solved = asFloor;
          continue;
        }

        g[y][x] = '#';
        const asWall = solveLevel({ ...current, grid: gridToStrings(g) }, { maxStates: 20_000 });
        if (
          asWall.solvable &&
          asWall.optimalMoves !== null &&
          asWall.optimalMoves === curMoves
        ) {
          current = { ...current, grid: gridToStrings(g) };
          solved = asWall;
          continue;
        }

        if (!isCrossed || !sensible) {
          if (asWall.solvable && asWall.optimalMoves !== null) {
            current = { ...current, grid: gridToStrings(g) };
            solved = asWall;
            continue;
          }
          g[y][x] = '.';
          if (asFloor.solvable && asFloor.optimalMoves !== null) {
            current = { ...current, grid: gridToStrings(g) };
            solved = asFloor;
            continue;
          }
        }

        g[y][x] = ch;
      }
    }
  }

  // 3. Clean up random unused pits '~'
  {
    const g = cloneGrid(current.grid);
    const { activePits } = traceUsedCells(current);
    for (let y = 1; y < g.length - 1; y++) {
      for (let x = 1; x < g[0].length - 1; x++) {
        if (g[y][x] !== '~') continue;
        if (activePits.has(`${x},${y}`)) continue;
        const curMoves = solved.optimalMoves ?? 0;

        g[y][x] = '.';
        const asFloor = solveLevel({ ...current, grid: gridToStrings(g) }, { maxStates: 20_000 });
        if (asFloor.solvable && asFloor.optimalMoves === curMoves) {
          current = { ...current, grid: gridToStrings(g) };
          solved = asFloor;
          continue;
        }

        g[y][x] = '#';
        const asWall = solveLevel({ ...current, grid: gridToStrings(g) }, { maxStates: 20_000 });
        if (asWall.solvable && asWall.optimalMoves === curMoves) {
          current = { ...current, grid: gridToStrings(g) };
          solved = asWall;
          continue;
        }

        g[y][x] = '~';
      }
    }
  }

  // 4. Sculpt unreachable floor pockets into solid walls '#'
  const st = parseLevel(current);
  const visited = new Set<number>();
  const q: Pos[] = st.players.map((p) => p.pos);
  for (const p of q) visited.add(p.y * st.width + p.x);

  const protectedIdx = new Set<number>();
  for (const t of st.turnstiles) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = t.pivot.x + dx;
        const ny = t.pivot.y + dy;
        if (nx >= 0 && nx < st.width && ny >= 0 && ny < st.height) {
          protectedIdx.add(ny * st.width + nx);
        }
      }
    }
  }

  let head = 0;
  while (head < q.length) {
    const cur = q[head++];
    for (const d of DIRECTIONS) {
      const nx = cur.x + DIR_DELTA[d].x;
      const ny = cur.y + DIR_DELTA[d].y;
      if (nx <= 0 || nx >= st.width - 1 || ny <= 0 || ny >= st.height - 1) continue;
      const idx = ny * st.width + nx;
      if (visited.has(idx)) continue;
      if (st.tiles[idx] === 'wall') continue;
      visited.add(idx);
      q.push({ x: nx, y: ny });
    }
  }

  const sculptedTiles: TileType[] = [...st.tiles];
  let changed = false;
  for (let y = 1; y < st.height - 1; y++) {
    for (let x = 1; x < st.width - 1; x++) {
      const idx = y * st.width + x;
      if (!visited.has(idx) && !protectedIdx.has(idx) && sculptedTiles[idx] === 'floor') {
        sculptedTiles[idx] = 'wall';
        changed = true;
      }
    }
  }

  if (changed) {
    const sculpted = serializeStateToLevel(
      { ...st, tiles: sculptedTiles },
      { id: current.id, world: current.world, name: current.name },
    );
    const check = solveLevel(sculpted, { maxStates });
    if (check.solvable && check.optimalMoves === solved.optimalMoves) {
      current = sculpted;
    }
  }

  return current;
}

interface PoolItem {
  level: LevelDef;
  lineage: number;
}

interface ArchiveEntry {
  level: LevelDef;
  analysis: PuzzleAnalysis;
  lineage: number;
}

function meetsPackCriteria(pack: PackConfig, a: PuzzleAnalysis): boolean {
  if (!a.solvable || a.exhausted) return false;
  if (a.optimalMoves < pack.minMoves || a.optimalMoves > pack.maxMoves) return false;
  if (a.unusedBlocks > 0 || a.unusedTurnstiles > 0) return false;
  if (a.actionDensity < 0.22) return false;
  if (a.statesExplored < 25) return false;
  if (a.walkOnlyBypass) return false;

  if (a.totalOneWayTiles > 0 && a.distinctOneWaysCrossed < a.totalOneWayTiles) {
    return false;
  }

  if (pack.id === 'gears') {
    return a.linkedSpins >= 1 && a.linkEssential && a.totalOneWayTiles === 0;
  }
  if (pack.id === 'oneway') {
    return a.oneWayEssential && a.distinctOneWaysCrossed >= 1;
  }
  return a.coopRequired && a.forcedSwitches >= 1 && (a.linkEssential || a.oneWayEssential);
}

function getNicheKey(level: LevelDef, a: PuzzleAnalysis, lineage: number): string {
  const tier = classifySizeTier(level);
  const moveBucket = Math.floor(a.optimalMoves / 4);
  const mechSig = [
    a.blockDrops > 0 ? 'B' : '',
    a.overhangEvents > 0 ? 'O' : '',
    a.multiSpinTurnstiles > 0 ? 'M' : '',
    a.distinctLinkGroupsUsed >= 2 ? 'GG' : a.linkedSpins > 0 ? 'G' : '',
    a.oneWayCrossings > 0 ? 'W' : '',
    a.forcedSwitches > 0 ? 'C' : '',
  ].join('');
  return `${lineage}:${tier}:${moveBucket}:${mechSig}`;
}

function generatePack(pack: PackConfig): ArchiveEntry[] {
  const rng = new Rng(pack.seed);
  const archive = new Map<string, ArchiveEntry>();
  const pool: PoolItem[] = [];
  let nextLineage = 1;

  console.log(`\n🔍 Generating "${pack.worldName}" (target ${pack.targetCount}, ${pack.iterations} iterations)...`);

  for (let i = 0; i < pack.iterations; i++) {
    let candidate: LevelDef | null = null;
    let lineage = 0;

    if (pool.length === 0 || rng.chance(0.5)) {
      candidate = generateSeedCandidate(rng, pack);
      lineage = nextLineage++;
    } else {
      const parent = rng.pick(pool);
      candidate = mutateLevel(rng, parent.level, pack);
      lineage = parent.lineage;
    }
    if (!candidate) continue;

    const fast = analyzeLevel(candidate, { maxStates: 8_000, checkEssentiality: false });
    if (
      !fast.solvable ||
      fast.optimalMoves < pack.minMoves - 2 ||
      fast.optimalMoves > pack.maxMoves + 4
    ) {
      continue;
    }

    if (fast.interestingness >= 34 && fast.unusedBlocks === 0 && fast.unusedTurnstiles === 0) {
      pool.push({ level: candidate, lineage });
      if (pool.length > 110) {
        pool.splice(rng.int(0, pool.length - 1), 1);
      }
    }

    if (pack.id === 'gears' && fast.linkedSpins === 0) continue;
    if (pack.id === 'oneway' && fast.distinctOneWaysCrossed === 0) continue;
    if (pack.id === 'master' && fast.forcedSwitches === 0) continue;

    const quickPruned =
      fast.totalOneWayTiles > fast.distinctOneWaysCrossed
        ? sculptAndPrune(candidate, 12_000)
        : candidate;

    const full = analyzeLevel(quickPruned, { maxStates: 15_000, checkEssentiality: true });
    if (!meetsPackCriteria(pack, full)) continue;

    const niche = getNicheKey(quickPruned, full, lineage);
    const existing = archive.get(niche);
    if (!existing || full.interestingness > existing.analysis.interestingness) {
      archive.set(niche, { level: quickPruned, analysis: full, lineage });
      pool.push({ level: quickPruned, lineage });
    }
  }

  // Balanced diversity selection across compact, tall (portrait-friendly), and wide multi-chamber tiers!
  const ranked = [...archive.values()].sort(
    (a, b) => b.analysis.interestingness - a.analysis.interestingness,
  );

  const curated: ArchiveEntry[] = [];
  const usedLineages = new Set<number>();
  const seenGrids = new Set<string>();
  const dimCounts = new Map<string, number>();

  const trySelect = (
    tierFilter: SizeTier | null,
    limit: number,
    maxPerDim: number,
    preferDualGear = false,
  ): void => {
    for (const entry of ranked) {
      if (curated.length >= limit) break;
      if (usedLineages.has(entry.lineage)) continue;
      if (tierFilter !== null && classifySizeTier(entry.level) !== tierFilter) continue;
      if (preferDualGear && entry.analysis.distinctLinkGroupsUsed < 2) continue;

      const dimKey = `${entry.level.grid[0].length}x${entry.level.grid.length}`;
      if ((dimCounts.get(dimKey) ?? 0) >= maxPerDim) continue;

      const sculpted = sculptAndPrune(entry.level, 55_000);
      const verified = analyzeLevel(sculpted, { maxStates: 75_000, checkEssentiality: true });
      if (!meetsPackCriteria(pack, verified)) continue;
      if (hasOptionalMechanismBypass(sculpted, 30_000)) continue;

      const sig = `${sculpted.grid.join('|')}#${JSON.stringify(sculpted.turnstiles ?? [])}`;
      if (seenGrids.has(sig)) continue;
      seenGrids.add(sig);
      usedLineages.add(entry.lineage);
      dimCounts.set(dimKey, (dimCounts.get(dimKey) ?? 0) + 1);

      curated.push({ level: sculpted, analysis: verified, lineage: entry.lineage });
    }
  };

  // First pull up to 3 dual-gear puzzles (if any), then balance tall, wide, and compact tiers
  if (pack.id === 'gears' || pack.id === 'master') {
    trySelect(null, 3, 2, true);
  }
  const perTier = Math.floor(pack.targetCount / 3);
  trySelect('tall', Math.min(pack.targetCount, curated.length + perTier), 3);
  trySelect('wide', Math.min(pack.targetCount, curated.length + perTier), 3);
  trySelect('compact', pack.targetCount, 3);
  // Fill any remaining slots across all tiers
  trySelect(null, pack.targetCount, 5);
  trySelect(null, pack.targetCount, pack.targetCount);

  curated.sort((a, b) =>
    a.analysis.difficulty !== b.analysis.difficulty
      ? a.analysis.difficulty - b.analysis.difficulty
      : a.analysis.optimalMoves - b.analysis.optimalMoves,
  );

  return curated.map((item, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const name = pack.names[idx % pack.names.length];
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const finalLevel: LevelDef = {
      id: `gen-${pack.id}-${num}-${slug}`,
      world: pack.worldId,
      name,
      par: item.analysis.optimalMoves,
      difficulty: item.analysis.difficulty,
      grid: item.level.grid,
      ...(item.level.turnstiles && item.level.turnstiles.length > 0
        ? { turnstiles: item.level.turnstiles }
        : {}),
    };
    return { level: finalLevel, analysis: item.analysis, lineage: item.lineage };
  });
}

function formatPackFile(pack: PackConfig, entries: readonly ArchiveEntry[]): string {
  const levelsCode = entries
    .map(({ level, analysis }) => {
      const gridLines = level.grid.map((row) => `      '${row}',`).join('\n');
      const tsCode =
        level.turnstiles && level.turnstiles.length > 0
          ? `\n    turnstiles: [\n${level.turnstiles
              .map((t) => {
                const arms = t.arms.map((a) => `'${a}'`).join(', ');
                const lg = t.linkGroup !== undefined ? `, linkGroup: ${t.linkGroup}` : '';
                return `      { x: ${t.x}, y: ${t.y}, arms: [${arms}]${lg} },`;
              })
              .join('\n')}\n    ],`
          : '';

      return `  // Score: ${analysis.interestingness} | Diff: ${analysis.difficulty} | Size: ${level.grid[0].length}x${level.grid.length} | States: ${analysis.statesExplored} | Gears: ${analysis.distinctLinkGroupsUsed} | Symmetry: ${(analysis.symmetryScore * 100).toFixed(0)}%
  {
    id: '${level.id}',
    world: ${level.world},
    name: '${level.name}',
    par: ${level.par},
    difficulty: ${level.difficulty},
    grid: [
${gridLines}
    ],${tsCode}
  },`;
    })
    .join('\n');

  return `// Auto-generated by scripts/generate-levels.ts — sorted by estimated difficulty.
import { LevelDef } from '../../engine/types.ts';

export const ${pack.exportName}: readonly LevelDef[] = [
${levelsCode}
];
`;
}

function main(): void {
  const outDir = path.resolve('src/levels/generated');
  fs.mkdirSync(outDir, { recursive: true });

  const requestedPack = process.argv[2] as PackId | undefined;
  const packsToRun = requestedPack ? PACKS.filter((p) => p.id === requestedPack) : PACKS;
  if (packsToRun.length === 0) {
    console.error(`Unknown pack "${requestedPack}". Use: gears | oneway | master`);
    process.exit(1);
  }

  for (const pack of packsToRun) {
    const entries = generatePack(pack);
    const filePath = path.join(outDir, pack.fileName);
    fs.writeFileSync(filePath, formatPackFile(pack, entries), 'utf8');

    console.log(`✨ Wrote ${entries.length} level(s) -> src/levels/generated/${pack.fileName}`);
    for (const { level, analysis } of entries) {
      console.log(
        `   [${level.id}] ${level.name.padEnd(16)} | ${(level.grid[0].length + 'x' + level.grid.length).padStart(4)} | Diff ${String(level.difficulty).padStart(2)} | Par ${String(level.par).padStart(2)} | Gears ${analysis.distinctLinkGroupsUsed} | Arrows ${analysis.distinctOneWaysCrossed}/${analysis.totalOneWayTiles} | States ${String(analysis.statesExplored).padStart(5)}`,
      );
    }
  }
}

main();
