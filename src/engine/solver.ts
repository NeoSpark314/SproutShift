import { parseLevel } from './parser.ts';
import { applyMove } from './rules.ts';
import { DIRECTIONS, Direction, GameState, LevelDef } from './types.ts';

export interface SolverStep {
  readonly playerIndex: number;
  readonly playerId: number;
  readonly dir: Direction;
}

export interface SolverDiagnostics {
  readonly blocksMoved: readonly string[];
  readonly blocksDropped: readonly string[];
  readonly turnstilesRotated: readonly string[];
  readonly unusedBlocks: readonly string[];
  readonly unusedTurnstiles: readonly string[];
}

export interface SolveResult {
  readonly solvable: boolean;
  readonly exhausted: boolean;
  readonly optimalMoves: number | null;
  readonly solution: readonly SolverStep[] | null;
  readonly statesExplored: number;
  readonly durationMs: number;
  readonly diagnostics: SolverDiagnostics | null;
}

export interface SolveOptions {
  readonly maxStates?: number;
}

/**
 * Compact canonical key for BFS deduplication.
 * Intentionally excludes activePlayerIndex, facing, and move count so
 * switching characters has zero cost and identical board configurations merge.
 */
export function hashGameState(state: GameState): string {
  // 1. Players
  let key = '';
  for (let i = 0; i < state.players.length; i++) {
    const p = state.players[i];
    if (i > 0) key += ',';
    key += p.exited ? 'X' : `${p.pos.x}:${p.pos.y}`;
  }

  // 2. Blocks (encoded by anchor cell since blocks are rigid; order is sorted by id)
  key += '|';
  for (let i = 0; i < state.blocks.length; i++) {
    const b = state.blocks[i];
    if (i > 0) key += ',';
    const anchor = b.cells[0];
    key += `${b.id}@${anchor.x}:${anchor.y}`;
  }

  // 3. Turnstiles (arms are always canonically sorted)
  key += '|';
  for (let i = 0; i < state.turnstiles.length; i++) {
    if (i > 0) key += ',';
    key += state.turnstiles[i].arms.join('');
  }

  // 4. Filled pits (indices of 'filled_pit' tiles)
  key += '|';
  let firstPit = true;
  for (let i = 0; i < state.tiles.length; i++) {
    if (state.tiles[i] === 'filled_pit') {
      if (!firstPit) key += ',';
      firstPit = false;
      key += i;
    }
  }

  return key;
}

interface BfsNode {
  state: GameState;
  parentIdx: number;
  step: SolverStep | null;
}

function analyzeSolution(initial: GameState, steps: readonly SolverStep[]): SolverDiagnostics {
  let state = initial;
  const blocksMoved = new Set<string>();
  const blocksDropped = new Set<string>();
  const turnstilesRotated = new Set<string>();

  for (const step of steps) {
    const withActive =
      state.activePlayerIndex === step.playerIndex
        ? state
        : { ...state, activePlayerIndex: step.playerIndex };
    const res = applyMove(withActive, step.dir);
    for (const ev of res.events) {
      if (ev.type === 'block_push') blocksMoved.add(ev.blockId);
      else if (ev.type === 'block_drop') blocksDropped.add(ev.blockId);
      else if (ev.type === 'turnstile_rotate') turnstilesRotated.add(ev.turnstileId);
    }
    state = res.state;
  }

  const unusedBlocks = initial.blocks
    .map((b) => b.id)
    .filter((id) => !blocksMoved.has(id));
  const unusedTurnstiles = initial.turnstiles
    .map((t) => t.id)
    .filter((id) => !turnstilesRotated.has(id));

  return {
    blocksMoved: [...blocksMoved],
    blocksDropped: [...blocksDropped],
    turnstilesRotated: [...turnstilesRotated],
    unusedBlocks,
    unusedTurnstiles,
  };
}

/**
 * Exact Breadth-First Search solver finding the true minimum move sequence.
 */
export function solveState(initialState: GameState, options: SolveOptions = {}): SolveResult {
  const maxStates = options.maxStates ?? 120_000;
  const startTime = performance.now();

  if (initialState.status === 'won') {
    return {
      solvable: true,
      exhausted: false,
      optimalMoves: 0,
      solution: [],
      statesExplored: 1,
      durationMs: performance.now() - startTime,
      diagnostics: analyzeSolution(initialState, []),
    };
  }

  const visited = new Set<string>();
  visited.add(hashGameState(initialState));

  const queue: BfsNode[] = [{ state: initialState, parentIdx: -1, step: null }];
  let head = 0;

  while (head < queue.length) {
    const currentIdx = head;
    const node = queue[head++];
    const state = node.state;

    for (let pIdx = 0; pIdx < state.players.length; pIdx++) {
      const player = state.players[pIdx];
      if (player.exited) continue;

      const activeState =
        state.activePlayerIndex === pIdx
          ? state
          : { ...state, activePlayerIndex: pIdx };

      for (let dIdx = 0; dIdx < DIRECTIONS.length; dIdx++) {
        const dir = DIRECTIONS[dIdx];
        const res = applyMove(activeState, dir);
        if (!res.moved) continue;

        const step: SolverStep = {
          playerIndex: pIdx,
          playerId: player.id,
          dir,
        };

        if (res.state.status === 'won') {
          // Reconstruct path
          const solution: SolverStep[] = [step];
          let cursor = currentIdx;
          while (cursor >= 0) {
            const cur = queue[cursor];
            if (cur.step) solution.push(cur.step);
            cursor = cur.parentIdx;
          }
          solution.reverse();

          return {
            solvable: true,
            exhausted: false,
            optimalMoves: solution.length,
            solution,
            statesExplored: visited.size,
            durationMs: performance.now() - startTime,
            diagnostics: analyzeSolution(initialState, solution),
          };
        }

        const key = hashGameState(res.state);
        if (!visited.has(key)) {
          visited.add(key);
          if (visited.size > maxStates) {
            return {
              solvable: false,
              exhausted: true,
              optimalMoves: null,
              solution: null,
              statesExplored: visited.size,
              durationMs: performance.now() - startTime,
              diagnostics: null,
            };
          }
          queue.push({ state: res.state, parentIdx: currentIdx, step });
        }
      }
    }
  }

  return {
    solvable: false,
    exhausted: false,
    optimalMoves: null,
    solution: null,
    statesExplored: visited.size,
    durationMs: performance.now() - startTime,
    diagnostics: null,
  };
}

export function solveLevel(level: LevelDef, options?: SolveOptions): SolveResult {
  const initial = parseLevel(level);
  return solveState(initial, options);
}

export function formatSolution(steps: readonly SolverStep[], multiPlayer: boolean): string {
  if (!multiPlayer) {
    return steps.map((s) => s.dir).join('');
  }
  const parts: string[] = [];
  let lastId = -1;
  let run = '';
  for (const s of steps) {
    if (s.playerId !== lastId) {
      if (run) parts.push(`${lastId}:${run}`);
      lastId = s.playerId;
      run = s.dir;
    } else {
      run += s.dir;
    }
  }
  if (run) parts.push(`${lastId}:${run}`);
  return parts.join(' ');
}
