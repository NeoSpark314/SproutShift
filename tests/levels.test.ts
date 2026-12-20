import { describe, expect, it } from 'vitest';
import { solveLevel } from '../src/engine/solver.ts';
import { CAMPAIGN_LEVELS } from '../src/levels/index.ts';

describe('Campaign Levels Integrity', () => {
  it('has unique level IDs across the entire campaign', () => {
    const ids = new Set(CAMPAIGN_LEVELS.map((l) => l.id));
    expect(ids.size).toBe(CAMPAIGN_LEVELS.length);
  });

  for (const level of CAMPAIGN_LEVELS) {
    it(`[${level.id}] ${level.name} is solvable, matches exact par, and uses every piece`, () => {
      const res = solveLevel(level, { maxStates: 120_000 });
      expect(res.solvable).toBe(true);
      expect(res.optimalMoves).toBe(level.par);
      expect(res.diagnostics?.unusedBlocks).toEqual([]);
      expect(res.diagnostics?.unusedTurnstiles).toEqual([]);
    });
  }
});
