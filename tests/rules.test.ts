import { describe, expect, it } from 'vitest';
import { parseLevel, serializeStateToLevel } from '../src/engine/parser.ts';
import { applyMove, switchPlayer, tileAt } from '../src/engine/rules.ts';
import { GameSession } from '../src/engine/session.ts';
import { LevelDef } from '../src/engine/types.ts';

function makeLevel(grid: string[], turnstiles?: LevelDef['turnstiles']): LevelDef {
  return {
    id: 'test-level',
    world: 1,
    name: 'Test',
    grid,
    turnstiles,
  };
}

describe('Parser & Serializer', () => {
  it('parses grid, multi-tile blocks, players, and turnstiles and round-trips cleanly', () => {
    const level = makeLevel(
      [
        '#######',
        '#1.AA.#',
        '#..*..#',
        '#2.~.E#',
        '#######',
      ],
      [{ x: 3, y: 2, arms: ['W', 'N'] }],
    );

    const state = parseLevel(level);
    expect(state.width).toBe(7);
    expect(state.height).toBe(5);
    expect(state.players.map((p) => p.id)).toEqual([1, 2]);
    expect(state.blocks).toHaveLength(1);
    expect(state.blocks[0].id).toBe('A');
    expect(state.blocks[0].cells).toEqual([
      { x: 3, y: 1 },
      { x: 4, y: 1 },
    ]);
    expect(state.turnstiles).toHaveLength(1);
    expect(state.turnstiles[0].arms).toEqual(['N', 'W']);

    const roundTrip = serializeStateToLevel(state, {
      id: level.id,
      world: level.world,
      name: level.name,
    });
    expect(roundTrip.grid).toEqual(level.grid);
    expect(roundTrip.turnstiles).toEqual([{ x: 3, y: 2, arms: ['N', 'W'] }]);
  });
});

describe('Pushable Blocks & Kwirk Overhang Rules', () => {
  it('pushes a 1x1 block into a pit to create a walkable bridge', () => {
    const level = makeLevel([
      '#######',
      '#1A~E.#',
      '#######',
    ]);
    const session = new GameSession(level);

    // Push A into ~
    const r1 = session.move('E');
    expect(r1.moved).toBe(true);
    expect(r1.events.some((e) => e.type === 'block_drop')).toBe(true);
    expect(session.state.blocks).toHaveLength(0);
    expect(tileAt(session.state, { x: 3, y: 1 })).toBe('filled_pit');

    // Walk across filled pit onto exit
    expect(session.move('E').moved).toBe(true);
    const winStep = session.move('E');
    expect(winStep.moved).toBe(true);
    expect(session.state.status).toBe('won');
  });

  it('supports Kwirk overhang: a 2x1 block slides over a 1-wide pit without falling in', () => {
    const level = makeLevel([
      '#########',
      '#1AA.~.E#',
      '#########',
    ]);
    const session = new GameSession(level);

    // Move 1: push AA right to (3,1),(4,1) - still on floor
    expect(session.move('E').moved).toBe(true);
    expect(session.state.blocks).toHaveLength(1);

    // Move 2: push AA right to (4,1),(5,1) where (5,1) is a pit -> OVERHANGS, does NOT fall!
    const r2 = session.move('E');
    expect(r2.moved).toBe(true);
    expect(r2.events.some((e) => e.type === 'block_drop')).toBe(false);
    expect(session.state.blocks).toHaveLength(1);
    expect(tileAt(session.state, { x: 5, y: 1 })).toBe('pit');

    // Move 3: push AA right again to (5,1),(6,1) where (6,1) is floor -> still stays upright!
    const r3 = session.move('E');
    expect(r3.moved).toBe(true);
    expect(session.state.blocks).toHaveLength(1);
  });

  it('drops a 2x1 block only when ALL of its cells sit over pits', () => {
    const level = makeLevel([
      '#########',
      '#1AA~~.E#',
      '#########',
    ]);
    const session = new GameSession(level);

    // Push 1: AA at (3,1),(4,1) -> (3,1) is floor, (4,1) is pit -> overhangs!
    expect(session.move('E').moved).toBe(true);
    expect(session.state.blocks).toHaveLength(1);

    // Push 2: AA at (4,1),(5,1) -> BOTH are pits -> drops and fills both!
    const r2 = session.move('E');
    expect(r2.moved).toBe(true);
    expect(r2.events.some((e) => e.type === 'block_drop')).toBe(true);
    expect(session.state.blocks).toHaveLength(0);
    expect(tileAt(session.state, { x: 4, y: 1 })).toBe('filled_pit');
    expect(tileAt(session.state, { x: 5, y: 1 })).toBe('filled_pit');
  });

  it('prevents pushing an overhanging block if doing so would step the player into the uncovered pit', () => {
    const level = makeLevel([
      '#######',
      '#..1..#',
      '#.A~..#',
      '#.....#',
      '#######',
    ]);
    // Put a 2x1 block overhanging (3,2) pit:
    const overhangLevel = makeLevel([
      '#######',
      '#...1.#',
      '#..AA.#',
      '#.....#',
      '#######',
    ]);
    // Manually mark (4,2) as a pit underneath the right half of AA
    const base = parseLevel(overhangLevel);
    const tiles = [...base.tiles];
    tiles[2 * base.width + 4] = 'pit';
    const state = { ...base, tiles };

    // Player at (4,1) pushes South into (4,2) which is a pit underneath AA -> must be blocked!
    const res = applyMove(state, 'S');
    expect(res.moved).toBe(false);
    expect(res.events[0].type).toBe('player_bump');
  });

  it('blocks pushing a block onto the Exit tile', () => {
    const level = makeLevel([
      '######',
      '#1AE.#',
      '######',
    ]);
    const state = parseLevel(level);
    const res = applyMove(state, 'E');
    expect(res.moved).toBe(false);
  });
});

describe('Rotating Turnstiles', () => {
  it('rotates an I-turnstile 90 degrees CW when pushed perpendicularly and steps onto vacated tile', () => {
    const level = makeLevel(
      [
        '#######',
        '#1....#',
        '#..*..#',
        '#....E#',
        '#######',
      ],
      [{ x: 3, y: 2, arms: ['N', 'S'] }],
    );
    const session = new GameSession(level);
    // Player starts at (1,1), move East to (2,1) next to N arm at (3,1)
    expect(session.move('E').moved).toBe(true);
    const rot = session.move('E');
    expect(rot.moved).toBe(true);
    expect(session.state.players[0].pos).toEqual({ x: 3, y: 1 });
    expect(session.state.turnstiles[0].arms).toEqual(['E', 'W']);
    expect(rot.events.some((e) => e.type === 'turnstile_rotate' && e.rotation === 1)).toBe(true);
  });

  it('blocks pushing a turnstile arm along its length (parallel push)', () => {
    const level = makeLevel(
      [
        '#######',
        '#..1..#',
        '#.....#',
        '#..*..#',
        '#....E#',
        '#######',
      ],
      [{ x: 3, y: 3, arms: ['N'] }],
    );
    const state = parseLevel(level);
    // Player at (3,1) pushes South into N arm at (3,2) -> parallel -> blocked
    const res = applyMove(state, 'S');
    expect(res.moved).toBe(false);
  });

  it('blocks rotation when a diagonal sweep corner is obstructed by a wall or block', () => {
    const level = makeLevel(
      [
        '#######',
        '#.1.#.#',
        '#..*..#',
        '#....E#',
        '#######',
      ],
      [{ x: 3, y: 2, arms: ['N', 'S'] }],
    );
    // Wall at (4,1) is the NE sweep corner for N -> E!
    const state = parseLevel(level);
    const res = applyMove(state, 'E');
    expect(res.moved).toBe(false);
  });

  it('allows turnstile arms to sweep freely over pits', () => {
    const level = makeLevel(
      [
        '#######',
        '#.1.~.#',
        '#..*~.#',
        '#~~..E#',
        '#######',
      ],
      [{ x: 3, y: 2, arms: ['N', 'S'] }],
    );
    // NE corner (4,1), E dest (4,2), SW corner (2,3), W dest (2,2) have pits at (4,1),(4,2),(2,3)
    const state = parseLevel(level);
    const res = applyMove(state, 'E');
    expect(res.moved).toBe(true);
    expect(res.state.turnstiles[0].arms).toEqual(['E', 'W']);
    expect(res.state.players[0].pos).toEqual({ x: 3, y: 1 });
  });

  it('handles 4-arm (+) revolving door pass-through when all 4 quadrants are clear', () => {
    const level = makeLevel(
      [
        '#######',
        '#.1...#',
        '#..*..#',
        '#....E#',
        '#######',
      ],
      [{ x: 3, y: 2, arms: ['N', 'E', 'S', 'W'] }],
    );
    const state = parseLevel(level);
    // Player at (2,1) pushes East into N arm (3,1); W arm swings into (3,1), player passes through to (4,1)
    const res = applyMove(state, 'E');
    expect(res.moved).toBe(true);
    expect(res.state.players[0].pos).toEqual({ x: 4, y: 1 });
    expect(res.events.some((e) => e.type === 'turnstile_rotate' && e.rotation === 1)).toBe(true);
  });

  it('locks a 4-arm (+) turnstile when a block sits in the opposite quadrant', () => {
    const level = makeLevel(
      [
        '#######',
        '#.1...#',
        '#..*..#',
        '#...AE#',
        '#######',
      ],
      [{ x: 3, y: 2, arms: ['N', 'E', 'S', 'W'] }],
    );
    // Block A at (4,3) is the SE sweep corner for E -> S!
    const state = parseLevel(level);
    const res = applyMove(state, 'E');
    expect(res.moved).toBe(false);
  });
});

describe('Multi-Character Cooperation & Lossless Undo', () => {
  it('switches characters, requires all characters to exit, and supports undo-past-restart', () => {
    const level = makeLevel([
      '#######',
      '#12..E#',
      '#######',
    ]);
    const session = new GameSession(level);

    // Player 1 at (1,1) is blocked by Player 2 at (2,1)
    expect(session.move('E').moved).toBe(false);

    // Switch to Player 2
    const sw = session.switchCharacter();
    expect(sw.moved).toBe(true);
    expect(session.state.activePlayerIndex).toBe(1);

    // Move Player 2 to exit (3 steps E: 2->3->4->5)
    expect(session.move('E').moved).toBe(true);
    expect(session.move('E').moved).toBe(true);
    const p2Exit = session.move('E');
    expect(p2Exit.moved).toBe(true);
    expect(session.state.players[1].exited).toBe(true);
    expect(session.state.status).toBe('playing');
    // Automatically switched back to Player 1!
    expect(session.state.activePlayerIndex).toBe(0);

    // Test Restart + Undo-past-Restart!
    expect(session.restart()).toBe(true);
    expect(session.state.moves).toBe(0);
    expect(session.state.players[1].exited).toBe(false);

    // Undo recovers the exact pre-restart state!
    const recovered = session.undo();
    expect(recovered).not.toBeNull();
    expect(session.state.moves).toBe(3);
    expect(session.state.players[1].exited).toBe(true);

    // Finish level with Player 1 (4 steps E: 1->2->3->4->5)
    session.move('E');
    session.move('E');
    session.move('E');
    session.move('E');
    expect(session.state.status).toBe('won');
    expect(switchPlayer(session.state).moved).toBe(false);
  });
});
