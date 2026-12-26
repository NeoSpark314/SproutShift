import { sortDirections } from './parser.ts';
import { Direction, LevelDef, rotateDir } from './types.ts';

export type QuarterTurns = 0 | 1 | 2 | 3;

export interface LevelOrientation {
  readonly quarterTurns: QuarterTurns;
  readonly flipY: boolean;
}

const ARROW_CW: Readonly<Record<string, string>> = {
  '^': '>',
  '>': 'v',
  v: '<',
  '<': '^',
};

const ARROW_FLIP_Y: Readonly<Record<string, string>> = {
  '^': 'v',
  v: '^',
};

function rotateArrowCW(ch: string): string {
  return ARROW_CW[ch] ?? ch;
}

function flipArrowY(ch: string): string {
  return ARROW_FLIP_Y[ch] ?? ch;
}

function flipDirY(dir: Direction): Direction {
  if (dir === 'N') return 'S';
  if (dir === 'S') return 'N';
  return dir;
}

/**
 * Rotates a LevelDef 90 degrees clockwise, transforming grid dimensions (w x h -> h x w),
 * one-way arrow tiles, and turnstile pivot coordinates & arm directions.
 */
export function rotateLevel90CW(level: LevelDef): LevelDef {
  const h = level.grid.length;
  const w = level.grid[0]?.length ?? 0;
  if (h === 0 || w === 0) return level;

  const nextGrid: string[][] = Array.from({ length: w }, () => Array<string>(h));
  for (let y = 0; y < h; y++) {
    const row = level.grid[y];
    for (let x = 0; x < w; x++) {
      nextGrid[x][h - 1 - y] = rotateArrowCW(row[x]);
    }
  }

  const nextTurnstiles = level.turnstiles?.map((t) => ({
    x: h - 1 - t.y,
    y: t.x,
    arms: sortDirections(t.arms.map((a) => rotateDir(a, 1))),
    ...(t.linkGroup !== undefined ? { linkGroup: t.linkGroup } : {}),
  }));

  return {
    ...level,
    grid: nextGrid.map((r) => r.join('')),
    ...(nextTurnstiles ? { turnstiles: nextTurnstiles } : {}),
  };
}

/**
 * Mirrors a LevelDef vertically (top <-> bottom), transforming one-way arrows
 * and turnstile pivot coordinates & arm directions.
 */
export function flipLevelY(level: LevelDef): LevelDef {
  const h = level.grid.length;
  if (h === 0) return level;

  const nextGrid: string[] = [];
  for (let y = h - 1; y >= 0; y--) {
    let row = '';
    for (const ch of level.grid[y]) {
      row += flipArrowY(ch);
    }
    nextGrid.push(row);
  }

  const nextTurnstiles = level.turnstiles?.map((t) => ({
    x: t.x,
    y: h - 1 - t.y,
    arms: sortDirections(t.arms.map(flipDirY)),
    ...(t.linkGroup !== undefined ? { linkGroup: t.linkGroup } : {}),
  }));

  return {
    ...level,
    grid: nextGrid,
    ...(nextTurnstiles ? { turnstiles: nextTurnstiles } : {}),
  };
}

/**
 * Applies a dihedral symmetry transform (optional vertical flip + 0/90/180/270° CW rotation).
 * Preserves solvability, exact optimal par, and all puzzle mechanics.
 */
export function transformLevel(
  level: LevelDef,
  quarterTurns: QuarterTurns,
  flipY = false,
): LevelDef {
  let out = flipY ? flipLevelY(level) : level;
  for (let i = 0; i < quarterTurns; i++) {
    out = rotateLevel90CW(out);
  }
  return out;
}

const ORIENTATION_SCHEDULE: readonly LevelOrientation[] = [
  { quarterTurns: 0, flipY: false },
  { quarterTurns: 1, flipY: false },
  { quarterTurns: 2, flipY: true },
  { quarterTurns: 3, flipY: false },
  { quarterTurns: 2, flipY: false },
  { quarterTurns: 3, flipY: true },
  { quarterTurns: 0, flipY: true },
  { quarterTurns: 1, flipY: true },
];

/**
 * Deterministically assigns a fixed orientation per stage index so consecutive
 * generated levels vary across all four cardinal approach directions (→, ↓, ←, ↑)
 * and mirrored layouts.
 */
export function orientLevelForIndex(level: LevelDef, index: number, seedOffset = 0): LevelDef {
  const slot = Math.abs(index + seedOffset) % ORIENTATION_SCHEDULE.length;
  const { quarterTurns, flipY } = ORIENTATION_SCHEDULE[slot];
  return transformLevel(level, quarterTurns, flipY);
}
