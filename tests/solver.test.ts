import { describe, expect, it } from 'vitest';
import { hasWalkOnlyBypass } from '../src/engine/analyzer.ts';
import { parseLevel } from '../src/engine/parser.ts';
import { computeExitDistanceTable, formatSolution, solveLevel } from '../src/engine/solver.ts';
import { QuarterTurns, transformLevel } from '../src/engine/transform.ts';
import { LevelDef } from '../src/engine/types.ts';

describe('Optimal A* Solver & Precomputation', () => {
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

  it('respects maxMoves pruning bound accurately', () => {
    const level: LevelDef = {
      id: 'solver-bound',
      world: 1,
      name: 'Bounded Bridge',
      grid: [
        '########',
        '#1.A~E.#',
        '########',
      ],
    };
    const exact = solveLevel(level, { maxMoves: 4, skipDiagnostics: true });
    expect(exact.solvable).toBe(true);
    expect(exact.optimalMoves).toBe(4);
    expect(exact.diagnostics).toBeNull();

    const tooTight = solveLevel(level, { maxMoves: 3, skipDiagnostics: true });
    expect(tooTight.solvable).toBe(false);
    expect(tooTight.exhausted).toBe(false);
  });

  it('precomputed static exit distance accounts for auto-glide and revolving shortcuts', () => {
    const level: LevelDef = {
      id: 'solver-heuristic',
      world: 6,
      name: 'Glide & Revolve',
      grid: [
        '##########',
        '#1.>..E..#',
        '#....*...#',
        '#........#',
        '##########',
      ],
      turnstiles: [{ x: 5, y: 2, arms: ['N', 'W'] }],
    };
    const st = parseLevel(level);
    const dist = computeExitDistanceTable(st);
    const p1 = st.players[0].pos;
    const solved = solveLevel(level);
    expect(solved.solvable).toBe(true);
    // Player glides from (2,1) across '>' at (3,1) to (4,1) in 1 move,
    // then revolves through N-arm at (5,1) directly onto Exit at (6,1) in 1 move!
    expect(solved.optimalMoves).toBe(3);
    expect(dist[p1.y * st.width + p1.x]).toBeGreaterThan(0);
    expect(dist[p1.y * st.width + p1.x]).toBeLessThanOrEqual(solved.optimalMoves!);
  });

  it('fast static walk-only bypass detector distinguishes walkable vs blocked boards', () => {
    const walkable: LevelDef = {
      id: 'walk-yes',
      world: 1,
      name: 'Walkable',
      grid: [
        '#######',
        '#1.>E.#',
        '#######',
      ],
    };
    const blocked: LevelDef = {
      id: 'walk-no',
      world: 1,
      name: 'Blocked',
      grid: [
        '#######',
        '#1A~E.#',
        '#######',
      ],
    };
    expect(hasWalkOnlyBypass(walkable)).toBe(true);
    expect(hasWalkOnlyBypass(blocked)).toBe(false);
  });

  it('preserves exact optimal par across all 8 dihedral rotations and flips', () => {
    const level: LevelDef = {
      id: 'dihedral-check',
      world: 5,
      name: 'Symmetry Check',
      grid: [
        '##########',
        '#1.A.~.>E#',
        '#.....*..#',
        '#..*.....#',
        '#........#',
        '##########',
      ],
      turnstiles: [
        { x: 3, y: 3, arms: ['N', 'E'], linkGroup: 1 },
        { x: 6, y: 2, arms: ['N', 'S'], linkGroup: 1 },
      ],
    };
    const basePar = solveLevel(level).optimalMoves;
    expect(basePar).not.toBeNull();
    for (const flipY of [false, true]) {
      for (const q of [0, 1, 2, 3] as QuarterTurns[]) {
        const transformed = transformLevel(level, q, flipY);
        const solved = solveLevel(transformed);
        expect(solved.solvable).toBe(true);
        expect(solved.optimalMoves).toBe(basePar);
      }
    }
  });
});
