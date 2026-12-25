import fs from 'node:fs';
import path from 'node:path';
import { analyzeLevel, PuzzleAnalysis } from '../src/engine/analyzer.ts';
import { parseLevel, serializeStateToLevel, sortDirections } from '../src/engine/parser.ts';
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

interface PackConfig {
  readonly id: PackId;
  readonly worldId: number;
  readonly worldName: string;
  readonly worldSubtitle: string;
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
    worldName: 'Lab: Geared Mechanisms',
    worldSubtitle: 'Generated puzzles with synchronized linked turnstiles',
    fileName: 'gears.ts',
    exportName: 'GENERATED_GEARS_LEVELS',
    targetCount: 6,
    minMoves: 10,
    maxMoves: 30,
    iterations: 1600,
    seed: 314159,
    names: [
      'Coupled Shaft',
      'Teal Twin',
      'Remote Latch',
      'Gearbox Lock',
      'Sync Chamber',
      'Clockwork Pair',
      'Dual Spindle',
      'Meshed Vault',
    ],
  },
  {
    id: 'oneway',
    worldId: 6,
    worldName: 'Lab: One-Way Currents',
    worldSubtitle: 'Generated puzzles with directional floor valves',
    fileName: 'oneway.ts',
    exportName: 'GENERATED_ONEWAY_LEVELS',
    targetCount: 6,
    minMoves: 10,
    maxMoves: 32,
    iterations: 4500,
    seed: 271828,
    names: [
      'Slipstream',
      'Diode Gate',
      'No Return',
      'Eddy Loop',
      'Valve Court',
      'Current Lock',
      'Tide Switch',
      'Check Valve',
    ],
  },
  {
    id: 'master',
    worldId: 7,
    worldName: 'Lab: Deep Vault',
    worldSubtitle: 'Harder generated mixes with two sprouts, gears, and valves',
    fileName: 'master.ts',
    exportName: 'GENERATED_MASTER_LEVELS',
    targetCount: 6,
    minMoves: 14,
    maxMoves: 36,
    iterations: 1800,
    seed: 161803,
    names: [
      'Split Valve',
      'Twin Current',
      'Relay Shaft',
      'Mirror Lock',
      'Crosswind',
      'Vault Knot',
      'Deep Interlock',
      'Grand Relay',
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

function cloneGrid(grid: readonly string[]): string[][] {
  return grid.map((r) => r.split(''));
}

function gridToStrings(chars: string[][]): string[] {
  return chars.map((r) => r.join(''));
}

function isFreeForEntity(g: string[][], x: number, y: number, turnstiles: TurnstileDef[]): boolean {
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

/**
 * Architectural symmetric room templates tailored so mechanics have meaningful chokepoints.
 */
function makeRoomSkeleton(rng: Rng, w: number, h: number, pack: PackConfig): string[][] {
  const g: string[][] = [];
  for (let y = 0; y < h; y++) {
    const row: string[] = [];
    for (let x = 0; x < w; x++) {
      row.push(x === 0 || y === 0 || x === w - 1 || y === h - 1 ? '#' : '.');
    }
    g.push(row);
  }

  if (pack.id === 'oneway') {
    const template = rng.int(0, 2);
    if (template === 0) {
      // Twin-chamber vertical divider with 2 symmetric doorways (prime valve spots!)
      const midX = Math.floor(w / 2);
      for (let y = 1; y < h - 1; y++) g[y][midX] = '#';
      g[1][midX] = '.';
      g[h - 2][midX] = '.';
      if (w >= 10 && rng.chance(0.45)) {
        // Optional secondary symmetric notch
        g[Math.floor(h / 2)][2] = '#';
        g[Math.floor(h / 2)][w - 3] = '#';
      }
    } else if (template === 1 && h >= 6) {
      // Horizontal split loop: top gallery + bottom return with 2 symmetric vertical passages
      const midY = Math.floor(h / 2);
      for (let x = 1; x < w - 1; x++) g[midY][x] = '#';
      const gx = rng.int(1, 2);
      g[midY][gx] = '.';
      g[midY][w - 1 - gx] = '.';
    } else {
      // Symmetric twin pillars creating 3 tight lanes
      const px = rng.int(3, Math.floor(w / 2));
      const py = Math.floor(h / 2);
      g[py][px] = '#';
      g[py][w - 1 - px] = '#';
      if (h >= 6) {
        g[py - 1][px] = '#';
        g[py - 1][w - 1 - px] = '#';
      }
    }
    return g;
  }

  if (pack.id === 'gears') {
    const template = rng.int(0, 2);
    if (template === 0) {
      // Tight 5-row gear corridor (turnstiles span full height -> impossible to walk around!)
      if (h === 5 && rng.chance(0.5)) {
        // Optional symmetric corner wall blocking one sweep quadrant
        const cx = rng.pick([2, Math.floor(w / 2)]);
        g[1][cx] = '#';
        if (rng.chance(0.5)) g[h - 2][w - 1 - cx] = '#';
      }
    } else if (template === 1 && h >= 6) {
      // Framed East exit vault + symmetric West pocket
      g[h - 2][w - 2] = '#';
      g[h - 2][w - 3] = '#';
      g[h - 2][1] = '#';
      g[h - 2][2] = '#';
    } else {
      // Central moat or symmetric wall divider leaving turnstile bays clear
      const midX = Math.floor(w / 2);
      if (rng.chance(0.5)) {
        g[1][midX] = '#';
        g[h - 2][midX] = '#';
      } else {
        g[1][midX] = '~';
        g[h - 2][midX] = '~';
      }
    }
    return g;
  }

  // Master pack templates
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

/**
 * Finds architectural chokepoint cells (pinched between two walls/pits) ideal for one-way valves.
 */
function findPinchCells(g: string[][], turnstiles: TurnstileDef[]): Array<{ x: number; y: number; preferred: string[] }> {
  const h = g.length;
  const w = g[0].length;
  const isSolid = (x: number, y: number): boolean =>
    x < 0 || x >= w || y < 0 || y >= h || g[y][x] === '#' || g[y][x] === '~';

  const result: Array<{ x: number; y: number; preferred: string[] }> = [];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (!isFreeForEntity(g, x, y, turnstiles)) continue;
      const horizPinch = isSolid(x, y - 1) && isSolid(x, y + 1) && !isSolid(x - 1, y) && !isSolid(x + 1, y);
      const vertPinch = isSolid(x - 1, y) && isSolid(x + 1, y) && !isSolid(x, y - 1) && !isSolid(x, y + 1);
      if (horizPinch) result.push({ x, y, preferred: ['>', '<'] });
      else if (vertPinch) result.push({ x, y, preferred: ['^', 'v'] });
    }
  }
  return result;
}

function generateSeedCandidate(rng: Rng, pack: PackConfig): LevelDef | null {
  const sizes: readonly [number, number][] =
    pack.id === 'gears'
      ? [
          [9, 5],
          [10, 5],
          [11, 5],
          [10, 6],
          [11, 6],
        ]
      : pack.id === 'oneway'
        ? [
            [9, 5],
            [9, 6],
            [10, 6],
            [11, 6],
            [10, 7],
          ]
        : [
            [10, 5],
            [10, 6],
            [11, 6],
            [11, 7],
          ];
  const [w, h] = rng.pick(sizes);
  const g = makeRoomSkeleton(rng, w, h, pack);
  const turnstiles: TurnstileDef[] = [];

  // Place exit on East side
  const exitY = rng.chance(0.55) ? 1 : rng.int(1, h - 2);
  const exitX = w - 2;
  g[exitY][exitX] = 'E';
  if (g[exitY][exitX - 1] === '#') g[exitY][exitX - 1] = '.';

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
    const py = h === 5 ? 2 : rng.int(2, h - 3);
    const layout = rng.int(0, 2);
    let p1x: number;
    let p2x: number;
    let p2y = py;

    if (layout === 0) {
      // Interlocking distance-2 pair in center!
      p1x = Math.floor(w / 2) - 1;
      p2x = p1x + 2;
    } else if (layout === 1) {
      // Mirrored pair spanning West and East chambers
      p1x = 2;
      p2x = w - 3;
      if (h >= 6 && rng.chance(0.4)) p2y = h - 1 - py;
    } else {
      // Distance-3 pair (one free aisle between them)
      p1x = 3;
      p2x = Math.min(w - 3, 6);
    }

    g[py][p1x] = '.';
    g[p2y][p2x] = '.';
    // Clear initial arm neighborhood if needed so linked pair always places cleanly
    const a1 = rng.pick(ARM_SHAPES.slice(0, 14));
    const a2 = rng.pick(ARM_SHAPES.slice(0, 14));
    tryPlaceTurnstile(p1x, py, a1, 1);
    tryPlaceTurnstile(p2x, p2y, a2, 1);

    // Optional 3rd unlinked turnstile acting as a local obstacle
    if (rng.chance(0.35) && w >= 10) {
      const p3x = Math.floor((p1x + p2x) / 2);
      const p3y = h >= 6 ? h - 1 - py : 2;
      tryPlaceTurnstile(p3x, p3y, rng.pick(ARM_SHAPES.slice(4, 13)));
    }
  } else if (pack.id === 'oneway') {
    // 1 or 2 turnstiles placed away from the divider
    const tsCount = rng.int(0, 2);
    for (let i = 0; i < tsCount; i++) {
      const px = i === 0 ? rng.int(2, Math.max(2, Math.floor(w / 2) - 1)) : rng.int(Math.floor(w / 2) + 1, w - 3);
      const py = h === 5 ? 2 : rng.int(2, h - 3);
      if (g[py][px] === '.') {
        tryPlaceTurnstile(px, py, rng.pick(ARM_SHAPES.slice(4, 14)));
      }
    }
  } else {
    // Master pack: linked gear pair
    const py = h === 5 ? 2 : rng.int(2, h - 3);
    const p1x = rng.int(2, Math.max(2, Math.floor(w / 2) - 1));
    const p2x = rng.chance(0.55) ? p1x + 2 : Math.min(w - 3, w - 1 - p1x);
    g[py][p1x] = '.';
    g[py][p2x] = '.';
    tryPlaceTurnstile(p1x, py, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
    tryPlaceTurnstile(p2x, py, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
  }

  // Reverse-seeded pit + matching block placement
  const wantBlocks = pack.id === 'gears' ? rng.chance(0.65) : rng.chance(0.85);
  const blockLetters = ['A', 'B'];
  let bIdx = 0;

  if (wantBlocks) {
    const useBeam = rng.chance(0.4);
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
        const px = p === 0 && rng.chance(0.7) ? exitX - 1 : rng.int(2, w - 3);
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

  // Place one-way valves preferentially in pinch/doorway cells!
  if (pack.id === 'oneway' || (pack.id === 'master' && rng.chance(0.8))) {
    const pinches = findPinchCells(g, turnstiles);
    let placedArrows = 0;
    for (const pinch of pinches) {
      if (placedArrows >= 3) break;
      if (rng.chance(0.85)) {
        g[pinch.y][pinch.x] = rng.pick(pinch.preferred);
        placedArrows++;
      }
    }
    const targetArrows = pack.id === 'oneway' ? rng.int(2, 4) : rng.int(1, 2);
    for (let tries = 0; tries < 20 && placedArrows < targetArrows; tries++) {
      const ax = rng.int(2, w - 3);
      const ay = rng.int(1, h - 2);
      if (g[ay][ax] === '.') {
        g[ay][ax] = rng.pick(ONEWAY_CHARS);
        placedArrows++;
      }
    }
  }

  // Place Player 1 on West side
  let placedP1 = false;
  for (let tries = 0; tries < 30; tries++) {
    const px = rng.int(1, Math.min(3, w - 3));
    const py = rng.int(1, h - 2);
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
      const px = rng.int(Math.floor(w / 2), w - 2);
      const py = rng.int(1, h - 2);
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
    if (pinches.length > 0 && rng.chance(0.55)) {
      const p = rng.pick(pinches);
      g[p.y][p.x] = rng.pick(p.preferred);
    } else {
      const x = rng.int(1, w - 2);
      const y = rng.int(1, h - 2);
      const ch = g[y][x];
      if (ONEWAY_CHARS.includes(ch)) {
        g[y][x] = rng.chance(0.25) ? '.' : rng.pick(ONEWAY_CHARS);
      } else if (ch === '.') {
        g[y][x] = rng.pick(ONEWAY_CHARS);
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
      t.linkGroup = 1;
    } else if (turnstiles.filter((x) => x.linkGroup === 1).length > 2) {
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
    const nx = rng.chance(0.75) ? w - 2 : rng.int(w - 3, w - 2);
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

  // 2. Prune non-essential one-way arrows (every surviving arrow strictly contributes!)
  const g = cloneGrid(current.grid);
  for (let y = 1; y < g.length - 1; y++) {
    for (let x = 1; x < g[0].length - 1; x++) {
      if (!ONEWAY_CHARS.includes(g[y][x])) continue;
      const oldCh = g[y][x];
      g[y][x] = '.';
      const candidate: LevelDef = { ...current, grid: gridToStrings(g) };
      const check = solveLevel(candidate, { maxStates: 20_000 });
      const curMoves = solved.optimalMoves ?? 0;
      if (check.solvable && check.optimalMoves !== null && check.optimalMoves >= curMoves) {
        current = candidate;
        solved = check;
      } else {
        g[y][x] = oldCh;
      }
    }
  }

  // 3. Sculpt unreachable floor pockets into clean solid walls '#'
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

  if (pack.id === 'gears') {
    return a.linkedSpins >= 1 && a.linkEssential;
  }
  if (pack.id === 'oneway') {
    return a.oneWayEssential && (a.oneWayCrossings >= 1 || a.turnstileSpins >= 1 || a.blockDrops >= 1);
  }
  return (
    a.forcedSwitches >= 1 &&
    (a.linkEssential || a.oneWayEssential || (a.linkedSpins >= 1 && a.oneWayCrossings >= 1))
  );
}

function getNicheKey(a: PuzzleAnalysis, lineage: number): string {
  // Include lineage bucket so MAP-Elites preserves diverse independent topologies!
  const moveBucket = Math.floor(a.optimalMoves / 4);
  const mechSig = [
    a.blockDrops > 0 ? 'B' : '',
    a.overhangEvents > 0 ? 'O' : '',
    a.multiSpinTurnstiles > 0 ? 'M' : '',
    a.linkedSpins > 0 ? 'G' : '',
    a.oneWayCrossings > 0 ? 'W' : '',
    a.forcedSwitches > 0 ? 'C' : '',
  ].join('');
  return `${lineage}:${moveBucket}:${mechSig}`;
}

function generatePack(pack: PackConfig): ArchiveEntry[] {
  const rng = new Rng(pack.seed);
  const archive = new Map<string, ArchiveEntry>();
  const pool: PoolItem[] = [];
  let nextLineage = 1;

  console.log(`\n🔍 Generating "${pack.worldName}" (${pack.iterations} iterations)...`);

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
    if (!fast.solvable || fast.optimalMoves < pack.minMoves - 2 || fast.optimalMoves > pack.maxMoves + 4) {
      continue;
    }

    if (fast.interestingness >= 36 && fast.unusedBlocks === 0 && fast.unusedTurnstiles === 0) {
      pool.push({ level: candidate, lineage });
      if (pool.length > 80) {
        pool.splice(rng.int(0, pool.length - 1), 1);
      }
    }

    // Only run essentiality check when the candidate actually contains the pack's signature mechanic
    if (pack.id === 'gears' && fast.linkedSpins === 0) continue;
    if (pack.id === 'oneway' && !candidate.grid.some((r) => /[><^v]/.test(r))) continue;
    if (pack.id === 'master' && fast.forcedSwitches === 0) continue;

    const full = analyzeLevel(candidate, { maxStates: 15_000, checkEssentiality: true });
    if (!meetsPackCriteria(pack, full)) continue;

    const niche = getNicheKey(full, lineage);
    const existing = archive.get(niche);
    if (!existing || full.interestingness > existing.analysis.interestingness) {
      archive.set(niche, { level: candidate, analysis: full, lineage });
      pool.push({ level: candidate, lineage });
    }
  }

  // Pick at most ONE winner per lineage -> 100% structurally distinct puzzles!
  const ranked = [...archive.values()].sort(
    (a, b) => b.analysis.interestingness - a.analysis.interestingness,
  );

  const curated: ArchiveEntry[] = [];
  const usedLineages = new Set<number>();
  const seenGrids = new Set<string>();

  for (const entry of ranked) {
    if (curated.length >= pack.targetCount) break;
    if (usedLineages.has(entry.lineage)) continue;

    const sculpted = sculptAndPrune(entry.level, 50_000);
    const verified = analyzeLevel(sculpted, { maxStates: 60_000, checkEssentiality: true });
    if (!meetsPackCriteria(pack, verified)) continue;

    const sig = `${sculpted.grid.join('|')}#${JSON.stringify(sculpted.turnstiles ?? [])}`;
    if (seenGrids.has(sig)) continue;
    seenGrids.add(sig);
    usedLineages.add(entry.lineage);

    curated.push({ level: sculpted, analysis: verified, lineage: entry.lineage });
  }

  // Sort strictly by estimated difficulty ascending (tie-break by optimalMoves)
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

      return `  // Score: ${analysis.interestingness} | Diff: ${analysis.difficulty} | States: ${analysis.statesExplored} | Density: ${(analysis.actionDensity * 100).toFixed(0)}% | Symmetry: ${(analysis.symmetryScore * 100).toFixed(0)}%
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
        `   [${level.id}] ${level.name.padEnd(16)} | Diff ${String(level.difficulty).padStart(2)} | Par ${String(level.par).padStart(2)} | Score ${analysis.interestingness.toFixed(1).padStart(5)} | States ${String(analysis.statesExplored).padStart(5)} | Sym ${Math.round(analysis.symmetryScore * 100)}%`,
      );
    }
  }
}

main();
