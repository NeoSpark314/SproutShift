import {
  analyzeLevel,
  hasOptionalMechanismBypass,
  PuzzleAnalysis,
} from '../../src/engine/analyzer.ts';
import { LevelDef } from '../../src/engine/types.ts';
import { classifySizeTier, PackConfig, Rng, SizeTier } from './config.ts';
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

export function generatePack(pack: PackConfig): ArchiveEntry[] {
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

  if (pack.id === 'gears' || pack.id === 'master') {
    trySelect(null, 3, 2, true);
  }
  const perTier = Math.floor(pack.targetCount / 3);
  trySelect('tall', Math.min(pack.targetCount, curated.length + perTier), 3);
  trySelect('wide', Math.min(pack.targetCount, curated.length + perTier), 3);
  trySelect('compact', pack.targetCount, 3);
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

export function formatPackFile(pack: PackConfig, entries: readonly ArchiveEntry[]): string {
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
