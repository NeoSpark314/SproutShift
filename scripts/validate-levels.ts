import { parseLevel } from '../src/engine/parser.ts';
import { formatSolution, solveLevel } from '../src/engine/solver.ts';
import { CAMPAIGN_LEVELS } from '../src/levels/index.ts';

let hasErrors = false;

console.log(`\n🌱 Sprout Shift — Validating ${CAMPAIGN_LEVELS.length} campaign level(s)\n`);

for (const level of CAMPAIGN_LEVELS) {
  const initial = parseLevel(level);
  const multi = initial.players.length > 1;
  const res = solveLevel(level, { maxStates: 300_000 });

  if (!res.solvable) {
    hasErrors = true;
    const reason = res.exhausted
      ? `EXHAUSTED (${res.statesExplored} states)`
      : `UNSOLVABLE (${res.statesExplored} states)`;
    console.error(`❌ [${level.id}] ${level.name}: ${reason}`);
    continue;
  }

  const parStatus =
    level.par === undefined
      ? `par unset (optimal=${res.optimalMoves})`
      : level.par === res.optimalMoves
        ? `par=${level.par} ✓`
        : `par=${level.par} != optimal=${res.optimalMoves} ⚠`;

  const unused: string[] = [];
  if (res.diagnostics) {
    if (res.diagnostics.unusedBlocks.length) {
      unused.push(`unused blocks: ${res.diagnostics.unusedBlocks.join(',')}`);
    }
    if (res.diagnostics.unusedTurnstiles.length) {
      unused.push(`unused turnstiles: ${res.diagnostics.unusedTurnstiles.join(',')}`);
    }
  }

  const warnTag = unused.length ? `  [⚠ ${unused.join('; ')}]` : '';
  const solStr = formatSolution(res.solution!, multi);
  console.log(
    `✅ [${level.id}] ${level.name.padEnd(22)} | ${parStatus.padEnd(24)} | ${String(res.statesExplored).padStart(6)} states | ${res.durationMs.toFixed(1).padStart(5)}ms | ${solStr}${warnTag}`,
  );
}

console.log('');
if (hasErrors) {
  console.error('Level validation FAILED.');
  process.exit(1);
} else {
  console.log('All levels verified solvable.');
}
