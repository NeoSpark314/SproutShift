import os from 'node:os';
import { Worker } from 'node:worker_threads';
import {
  analyzeLevel,
  hasOptionalMechanismBypass,
} from '../../src/engine/analyzer.ts';
import { orientLevelForIndex } from '../../src/engine/transform.ts';
import { LevelDef } from '../../src/engine/types.ts';
import { classifySizeTier, PackConfig, SizeTier } from './config.ts';
import { sculptAndPrune } from './prune.ts';
import { ArchiveEntry, getNicheKey, meetsPackCriteria, runSearchShard } from './search.ts';

export type { ArchiveEntry };
export { meetsPackCriteria };

function defaultWorkerCount(): number {
  const cpus =
    typeof os.availableParallelism === 'function'
      ? os.availableParallelism()
      : os.cpus().length;
  return Math.max(1, Math.min(16, cpus - 2));
}

function runWorkerShard(
  pack: PackConfig,
  seed: number,
  iterations: number,
  lineageOffset: number,
): Promise<ArchiveEntry[]> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), {
      workerData: { pack, seed, iterations, lineageOffset },
    });
    worker.once('message', (entries: ArchiveEntry[]) => resolve(entries));
    worker.once('error', reject);
    worker.once('exit', (code) => {
      if (code !== 0) reject(new Error(`PCG worker exited with code ${code}`));
    });
  });
}

export async function generatePack(
  pack: PackConfig,
  requestedWorkers?: number,
): Promise<{ entries: ArchiveEntry[]; durationMs: number; workersUsed: number }> {
  const start = performance.now();
  const workers = Math.max(
    1,
    Math.min(pack.iterations, requestedWorkers ?? defaultWorkerCount()),
  );

  console.log(
    `\n🔍 Generating "${pack.worldName}" (target ${pack.targetCount}, ${pack.iterations} iterations, ${workers} worker${workers > 1 ? 's' : ''})...`,
  );

  let rawEntries: ArchiveEntry[];
  if (workers === 1) {
    rawEntries = runSearchShard(pack, pack.seed, pack.iterations, 0);
  } else {
    const baseIters = Math.floor(pack.iterations / workers);
    const remainder = pack.iterations % workers;
    const tasks: Promise<ArchiveEntry[]>[] = [];
    for (let w = 0; w < workers; w++) {
      const shardIters = baseIters + (w < remainder ? 1 : 0);
      const shardSeed = (pack.seed + w * 104729) >>> 0;
      const lineageOffset = w * 1_000_000;
      tasks.push(runWorkerShard(pack, shardSeed, shardIters, lineageOffset));
    }
    const shardResults = await Promise.all(tasks);
    rawEntries = shardResults.flat();
  }

  // Merge deterministically across all worker archives
  const archive = new Map<string, ArchiveEntry>();
  for (const entry of rawEntries) {
    const niche = getNicheKey(entry.level, entry.analysis, entry.lineage);
    const existing = archive.get(niche);
    if (!existing || entry.analysis.interestingness > existing.analysis.interestingness) {
      archive.set(niche, entry);
    }
  }

  const ranked = [...archive.values()].sort((a, b) => {
    if (b.analysis.interestingness !== a.analysis.interestingness) {
      return b.analysis.interestingness - a.analysis.interestingness;
    }
    return a.lineage - b.lineage;
  });

  const curated: ArchiveEntry[] = [];
  const usedLineages = new Set<number>();
  const seenGrids = new Set<string>();
  const dimCounts = new Map<string, number>();

  const trySelect = (
    tierFilter: SizeTier | null,
    limit: number,
    maxPerDim: number,
    opts: {
      preferDualGear?: boolean;
      preferMultiDrop?: boolean;
      preferLargeBlock?: boolean;
      minMoves?: number;
    } = {},
  ): void => {
    for (const entry of ranked) {
      if (curated.length >= limit) break;
      if (usedLineages.has(entry.lineage)) continue;
      if (tierFilter !== null && classifySizeTier(entry.level) !== tierFilter) continue;
      if (opts.preferDualGear && entry.analysis.distinctLinkGroupsUsed < 2) continue;
      if (opts.preferMultiDrop && entry.analysis.blockDrops < 2) continue;
      if (opts.preferLargeBlock && entry.analysis.multiTileDrops < 1) continue;
      if (opts.minMoves !== undefined && entry.analysis.optimalMoves < opts.minMoves) continue;

      const dimKey = `${entry.level.grid[0].length}x${entry.level.grid.length}`;
      if ((dimCounts.get(dimKey) ?? 0) >= maxPerDim) continue;

      const sculpted = sculptAndPrune(entry.level, 80_000);
      const verified = analyzeLevel(sculpted, {
        maxStates: 110_000,
        maxMoves: pack.maxMoves,
        checkEssentiality: true,
      });
      if (!meetsPackCriteria(pack, verified)) continue;
      if (hasOptionalMechanismBypass(sculpted, 40_000)) continue;

      const sig = `${sculpted.grid.join('|')}#${JSON.stringify(sculpted.turnstiles ?? [])}`;
      if (seenGrids.has(sig)) continue;
      seenGrids.add(sig);
      usedLineages.add(entry.lineage);
      dimCounts.set(dimKey, (dimCounts.get(dimKey) ?? 0) + 1);

      curated.push({ level: sculpted, analysis: verified, lineage: entry.lineage });
    }
  };

  // 1. Reserve 4 approachable compact intro stages so every world ramps up smoothly
  trySelect('compact', Math.min(pack.targetCount, 4), 2);

  // 2. Reserve genuine multi-block bridging combos & large polyomino drops across mid/late tiers
  trySelect('tall', Math.min(pack.targetCount, curated.length + 2), 2, { preferMultiDrop: true });
  trySelect('wide', Math.min(pack.targetCount, curated.length + 2), 2, { preferMultiDrop: true });
  trySelect('large', Math.min(pack.targetCount, curated.length + 3), 2, { preferMultiDrop: true });
  trySelect(null, Math.min(pack.targetCount, curated.length + 3), 2, { preferLargeBlock: true });

  // 3. Reserve dual-gear showcases in gears & master
  if (pack.id === 'gears' || pack.id === 'master') {
    trySelect('large', Math.min(pack.targetCount, curated.length + 2), 2, { preferDualGear: true });
    trySelect(null, Math.min(pack.targetCount, curated.length + 2), 3, { preferDualGear: true });
  }

  // 4. Round out size variety across tall, wide, large, and compact tiers
  trySelect('tall', Math.min(pack.targetCount, curated.length + 2), 3);
  trySelect('wide', Math.min(pack.targetCount, curated.length + 2), 3);
  trySelect('large', Math.min(pack.targetCount, curated.length + 2), 3);
  trySelect('compact', Math.min(pack.targetCount, curated.length + 1), 3);

  // 5. Fill any remaining slots up to targetCount while keeping dimension diversity
  trySelect(null, pack.targetCount, 4);
  trySelect(null, pack.targetCount, pack.targetCount);

  curated.sort((a, b) =>
    a.analysis.difficulty !== b.analysis.difficulty
      ? a.analysis.difficulty - b.analysis.difficulty
      : a.analysis.optimalMoves - b.analysis.optimalMoves,
  );

  const entries = curated.map((item, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const name = pack.names[idx % pack.names.length];
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const oriented = orientLevelForIndex(item.level, idx, pack.worldId);
    const finalLevel: LevelDef = {
      id: `gen-${pack.id}-${num}-${slug}`,
      world: pack.worldId,
      name,
      par: item.analysis.optimalMoves,
      difficulty: item.analysis.difficulty,
      grid: oriented.grid,
      ...(oriented.turnstiles && oriented.turnstiles.length > 0
        ? { turnstiles: oriented.turnstiles }
        : {}),
    };
    return { level: finalLevel, analysis: item.analysis, lineage: item.lineage };
  });

  return {
    entries,
    durationMs: performance.now() - start,
    workersUsed: workers,
  };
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
