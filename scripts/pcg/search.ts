import {
  analyzeLevel,
  hasWalkOnlyBypass,
  PuzzleAnalysis,
} from '../../src/engine/analyzer.ts';
import { LevelDef } from '../../src/engine/types.ts';
import { classifySizeTier, PackConfig, Rng } from './config.ts';
import { mutateLevel } from './mutate.ts';
import { sculptAndPrune } from './prune.ts';
import { generateSeedCandidate } from './templates.ts';

interface PoolItem {
  level: LevelDef;
  lineage: number;
}

export interface ArchiveEntry {
  level: LevelDef;
  analysis: PuzzleAnalysis;
  lineage: number;
}

export function meetsPackCriteria(pack: PackConfig, a: PuzzleAnalysis): boolean {
  if (!a.solvable || a.exhausted) return false;
  if (a.optimalMoves < pack.minMoves || a.optimalMoves > pack.maxMoves) return false;
  if (a.unusedBlocks > 0 || a.unusedTurnstiles > 0) return false;
  if (a.actionDensity < 0.22) return false;
  if (a.statesExplored < 14) return false;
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

export function getNicheKey(level: LevelDef, a: PuzzleAnalysis, lineage: number): string {
  const tier = classifySizeTier(level);
  const moveBucket = Math.floor(a.optimalMoves / 4);
  const mechSig = [
    a.blockDrops >= 2 ? 'B2' : a.blockDrops > 0 ? 'B' : '',
    a.multiTileDrops > 0 ? 'L' : '',
    a.overhangEvents > 0 ? 'O' : '',
    a.multiSpinTurnstiles > 0 ? 'M' : '',
    a.distinctLinkGroupsUsed >= 2 ? 'GG' : a.linkedSpins > 0 ? 'G' : '',
    a.oneWayCrossings > 0 ? 'W' : '',
    a.forcedSwitches > 0 ? 'C' : '',
  ].join('');
  return `${lineage}:${tier}:${moveBucket}:${mechSig}`;
}

/**
 * Executes one deterministic shard of the evolutionary MAP-Elites search.
 * Safe to run either inline or inside a Node worker_thread.
 */
export function runSearchShard(
  pack: PackConfig,
  seed: number,
  iterations: number,
  lineageOffset: number,
): ArchiveEntry[] {
  const rng = new Rng(seed);
  const archive = new Map<string, ArchiveEntry>();
  const pool: PoolItem[] = [];
  let nextLineage = lineageOffset + 1;

  for (let i = 0; i < iterations; i++) {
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

    // 5-microsecond static rejection of trivial walk-only bypass boards before A* search
    if (hasWalkOnlyBypass(candidate)) continue;

    const fast = analyzeLevel(candidate, {
      maxStates: 16_000,
      maxMoves: pack.maxMoves + 4,
      checkEssentiality: false,
    });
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

    const full = analyzeLevel(quickPruned, {
      maxStates: 30_000,
      maxMoves: pack.maxMoves,
      checkEssentiality: true,
    });
    if (!meetsPackCriteria(pack, full)) continue;

    const niche = getNicheKey(quickPruned, full, lineage);
    const existing = archive.get(niche);
    if (!existing || full.interestingness > existing.analysis.interestingness) {
      archive.set(niche, { level: quickPruned, analysis: full, lineage });
      pool.push({ level: quickPruned, lineage });
    }
  }

  return [...archive.values()];
}
