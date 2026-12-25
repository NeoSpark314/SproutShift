import { describe, expect, it } from 'vitest';
import { computeStars, getStarThresholds, summarizeWorldStars } from '../src/engine/scoring.ts';
import { LevelDef } from '../src/engine/types.ts';

describe('1-3 Star Scoring', () => {
  it('derives clean 2-star margins from par', () => {
    expect(getStarThresholds(6)).toEqual({ threeStar: 6, twoStar: 9 });
    expect(getStarThresholds(12)).toEqual({ threeStar: 12, twoStar: 15 });
    expect(getStarThresholds(20)).toEqual({ threeStar: 20, twoStar: 25 });
    expect(getStarThresholds(32)).toEqual({ threeStar: 32, twoStar: 40 });
  });

  it('awards 3, 2, 1, or 0 stars accurately', () => {
    expect(computeStars(undefined, 12)).toBe(0);
    expect(computeStars(12, 12)).toBe(3);
    expect(computeStars(10, 12)).toBe(3);
    expect(computeStars(13, 12)).toBe(2);
    expect(computeStars(15, 12)).toBe(2);
    expect(computeStars(16, 12)).toBe(1);
    expect(computeStars(40, 12)).toBe(1);
    expect(computeStars(14, undefined)).toBe(3);
  });

  it('summarizes earned and max stars for a world pack', () => {
    const levels: LevelDef[] = [
      { id: 'a', world: 1, name: 'A', par: 10, grid: ['####', '#1E#', '####'] },
      { id: 'b', world: 1, name: 'B', par: 10, grid: ['####', '#1E#', '####'] },
      { id: 'c', world: 1, name: 'C', par: 10, grid: ['####', '#1E#', '####'] },
    ];
    const summary = summarizeWorldStars(levels, {
      a: { completed: true, bestMoves: 10 }, // 3 stars
      b: { completed: true, bestMoves: 13 }, // 2 stars
    });
    expect(summary).toEqual({
      cleared: 2,
      total: 3,
      earnedStars: 5,
      maxStars: 9,
    });
  });
});
