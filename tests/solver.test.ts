import { describe, expect, it } from 'vitest';
import { formatSolution, solveLevel } from '../src/engine/solver.ts';
import { LevelDef } from '../src/engine/types.ts';

describe('BFS Optimal Solver', () => {
  it('finds exact optimal solution for block + pit puzzle and flags unused blocks', () => {
    const level: LevelDef = {
      id: 'solver-1',
      world: 1,
      name: 'Bridge',
      grid: [
        '########',
        '#1.A~E.#',
        '#..B...#',
        '########',
      ],
    };
    const res = solveLevel(level);
    expect(res.solvable).toBe(true);
    expect(res.optimalMoves).toBe(4); // E, E (push A into ~), E, E (exit)
    expect(formatSolution(res.solution!, false)).toBe('EEEE');
    expect(res.diagnostics?.blocksDropped).toEqual(['A']);
    expect(res.diagnostics?.unusedBlocks).toEqual(['B']);
  });

  it('detects unsolvable levels cleanly', () => {
    const level: LevelDef = {
      id: 'solver-impossible',
      world: 1,
      name: 'Impossible',
      grid: [
        '######',
        '#1~~E#',
        '######',
      ],
    };
    const res = solveLevel(level);
    expect(res.solvable).toBe(false);
    expect(res.exhausted).toBe(false);
  });

  it('solves 2-character cooperative turnstile puzzle optimally', () => {
    const level: LevelDef = {
      id: 'solver-coop',
      world: 4,
      name: 'Coop Gate',
      grid: [
        '#######',
        '#1...E#',
        '#..*..#',
        '#..#.2#',
        '#######',
      ],
      turnstiles: [{ x: 3, y: 2, arms: ['N', 'E'] }],
    };
    const res = solveLevel(level);
    expect(res.solvable).toBe(true);
    expect(res.optimalMoves).not.toBeNull();
    expect(res.diagnostics?.turnstilesRotated).toEqual(['T1']);
  });
});
