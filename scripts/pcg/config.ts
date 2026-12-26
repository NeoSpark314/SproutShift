import {
  DIR_DELTA,
  Direction,
  LevelDef,
  TurnstileDef,
} from '../../src/engine/types.ts';

export type PackId = 'gears' | 'oneway' | 'master';
export type SizeTier = 'compact' | 'tall' | 'wide' | 'large';

export interface PackConfig {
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

export const PACKS: readonly PackConfig[] = [
  {
    id: 'gears',
    worldId: 5,
    worldName: 'Geared Mechanisms',
    fileName: 'gears.ts',
    exportName: 'GENERATED_GEARS_LEVELS',
    targetCount: 20,
    minMoves: 10,
    maxMoves: 58,
    iterations: 12000,
    seed: 514265,
    names: [
      'Coupled Shaft',
      'Teal Twin',
      'Remote Latch',
      'Gearbox Lock',
      'Pinion Gate',
      'Timber Drive',
      'Sync Gallery',
      'Bridge Ratchet',
      'Vertical Drive',
      'Twin Spindle',
      'Countershaft',
      'Sprocket Moat',
      'Clockwork Tower',
      'Beam Flywheel',
      'Cog Bridge',
      'Meshed Sanctum',
      'Double Ratchet',
      'Iron Foundry',
      'Chrono Causeway',
      'Grand Clockwork',
    ],
  },
  {
    id: 'oneway',
    worldId: 6,
    worldName: 'One-Way Currents',
    fileName: 'oneway.ts',
    exportName: 'GENERATED_ONEWAY_LEVELS',
    targetCount: 20,
    minMoves: 10,
    maxMoves: 58,
    iterations: 18000,
    seed: 471888,
    names: [
      'Slipstream',
      'Diode Gate',
      'No Return',
      'Check Valve',
      'Drift Timber',
      'Eddy Loop',
      'Tide Switch',
      'Stone Weir',
      'Valve Court',
      'Crossflow',
      'Canal Causeway',
      'Sluice Tower',
      'Timber Lock',
      'Ring Current',
      'Floodgate Yard',
      'Lock Cascade',
      'Split Channel',
      'Basin Bridge',
      'Tidal Spire',
      'Current Citadel',
    ],
  },
  {
    id: 'master',
    worldId: 7,
    worldName: 'Deep Vault',
    fileName: 'master.ts',
    exportName: 'GENERATED_MASTER_LEVELS',
    targetCount: 20,
    minMoves: 14,
    maxMoves: 64,
    iterations: 22000,
    seed: 361899,
    names: [
      'Split Valve',
      'Twin Current',
      'Relay Shaft',
      'Mirror Lock',
      'Bridge Handshake',
      'Tandem Bay',
      'Crosswind Hall',
      'Dual Drive',
      'Moat Relay',
      'Vertical Relay',
      'Timber Vault',
      'Inner Sanctum',
      'Twin Causeway',
      'Vault Cascade',
      'Keystone Lock',
      'Obsidian Gears',
      'Echo Chamber',
      'Deep Foundry',
      'Sovereign Gate',
      'Vault Citadel',
    ],
  },
];

export class Rng {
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

export const ARM_SHAPES: readonly (readonly Direction[])[] = [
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

export const ONEWAY_CHARS: readonly string[] = ['^', '>', 'v', '<'];
export const CHAR_TO_DIR: Record<string, Direction> = { '^': 'N', '>': 'E', v: 'S', '<': 'W' };

export function cloneGrid(grid: readonly string[]): string[][] {
  return grid.map((r) => r.split(''));
}

export function gridToStrings(chars: string[][]): string[] {
  return chars.map((r) => r.join(''));
}

export function classifySizeTier(level: LevelDef): SizeTier {
  const w = level.grid[0].length;
  const h = level.grid.length;
  if (w * h >= 96) return 'large';
  if (h >= 8) return 'tall';
  if (w >= 11 && h >= 7) return 'wide';
  return 'compact';
}

export function isFreeForEntity(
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

export function isSensibleArrowSpot(g: string[][], x: number, y: number, arrowChar: string): boolean {
  const dir = CHAR_TO_DIR[arrowChar];
  if (!dir) return false;
  const d = DIR_DELTA[dir];
  const prev = g[y - d.y]?.[x - d.x];
  const next = g[y + d.y]?.[x + d.x];
  if (!prev || !next) return false;
  return prev !== '#' && next !== '#';
}
