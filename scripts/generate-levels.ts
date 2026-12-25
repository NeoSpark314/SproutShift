import fs from 'node:fs';
import path from 'node:path';
import { PackId, PACKS } from './pcg/config.ts';
import { formatPackFile, generatePack } from './pcg/curate.ts';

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
