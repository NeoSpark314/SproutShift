import fs from 'node:fs';
import path from 'node:path';
import { PackId, PACKS } from './pcg/config.ts';
import { formatPackFile, generatePack } from './pcg/curate.ts';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  let requestedPack: PackId | undefined;
  let workers: number | undefined;
  let dryRun = false;

  for (const arg of args) {
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg.startsWith('--workers=')) {
      const n = Number(arg.slice('--workers='.length));
      if (!Number.isInteger(n) || n < 1) {
        console.error(`Invalid --workers value: "${arg}"`);
        process.exit(1);
      }
      workers = n;
    } else if (!arg.startsWith('--')) {
      requestedPack = arg as PackId;
    }
  }

  const outDir = path.resolve('src/levels/generated');
  fs.mkdirSync(outDir, { recursive: true });

  const packsToRun = requestedPack ? PACKS.filter((p) => p.id === requestedPack) : PACKS;
  if (packsToRun.length === 0) {
    console.error(`Unknown pack "${requestedPack}". Use: gears | oneway | master`);
    process.exit(1);
  }

  const totalStart = performance.now();
  for (const pack of packsToRun) {
    const { entries, durationMs, workersUsed } = await generatePack(pack, workers);
    const secs = (durationMs / 1000).toFixed(2);
    const rate = Math.round(pack.iterations / Math.max(0.001, durationMs / 1000));

    if (!dryRun) {
      const filePath = path.join(outDir, pack.fileName);
      fs.writeFileSync(filePath, formatPackFile(pack, entries), 'utf8');
    }

    const verb = dryRun ? 'Dry-run produced' : 'Wrote';
    console.log(
      `✨ ${verb} ${entries.length} level(s) -> src/levels/generated/${pack.fileName} (${secs}s, ${rate.toLocaleString()} iter/s, ${workersUsed}w)`,
    );
    for (const { level, analysis } of entries) {
      console.log(
        `   [${level.id}] ${level.name.padEnd(16)} | ${(level.grid[0].length + 'x' + level.grid.length).padStart(4)} | Diff ${String(level.difficulty).padStart(2)} | Par ${String(level.par).padStart(2)} | Gears ${analysis.distinctLinkGroupsUsed} | Arrows ${analysis.distinctOneWaysCrossed}/${analysis.totalOneWayTiles} | States ${String(analysis.statesExplored).padStart(5)}`,
      );
    }
  }

  const totalSecs = ((performance.now() - totalStart) / 1000).toFixed(2);
  console.log(`\n⏱ Total generation time: ${totalSecs}s`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
