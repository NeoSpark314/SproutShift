import { describe, expect, it } from 'vitest';
import {
  analyzeLevel,
  checkCoopRequired,
  hasOptionalMechanismBypass,
  hasWalkOnlyBypass,
} from '../src/engine/analyzer.ts';
import { parseLevel } from '../src/engine/parser.ts';
import { solveLevel } from '../src/engine/solver.ts';
import { ALL_LEVELS, GENERATED_LEVELS, WORLDS } from '../src/levels/index.ts';

describe('All Levels Integrity (Campaign + Generated Lab)', () => {
  it('has unique level IDs across campaign and generated worlds', () => {
    const ids = new Set(ALL_LEVELS.map((l) => l.id));
    expect(ids.size).toBe(ALL_LEVELS.length);
  });

  it('keeps every generated world sorted by estimated difficulty ascending', () => {
    for (const w of WORLDS.filter((world) => world.category === 'generated')) {
      const levels = GENERATED_LEVELS.filter((l) => l.world === w.id);
      for (let i = 1; i < levels.length; i++) {
        const prev = levels[i - 1].difficulty ?? 0;
        const curr = levels[i].difficulty ?? 0;
        expect(curr).toBeGreaterThanOrEqual(prev);
      }
    }
  });

  it('ensures every generated one-way arrow is actually crossed (no fake walls)', () => {
    for (const level of GENERATED_LEVELS) {
      const a = analyzeLevel(level, { maxStates: 60_000, checkEssentiality: false });
      expect(a.solvable).toBe(true);
      expect(a.distinctOneWaysCrossed).toBe(a.totalOneWayTiles);
    }
  });

  for (const level of ALL_LEVELS) {
    it(`[${level.id}] ${level.name} is solvable, matches exact par, has no bypasses, and uses every piece`, () => {
      const res = solveLevel(level, { maxStates: 250_000 });
      expect(res.solvable).toBe(true);
      expect(res.optimalMoves).toBe(level.par);
      expect(res.diagnostics?.unusedBlocks).toEqual([]);
      expect(res.diagnostics?.unusedTurnstiles).toEqual([]);
      expect(hasWalkOnlyBypass(level)).toBe(false);
      expect(hasOptionalMechanismBypass(level)).toBe(false);
      if (parseLevel(level).players.length >= 2) {
        expect(checkCoopRequired(level)).toBe(true);
      }
    });
  }
});
