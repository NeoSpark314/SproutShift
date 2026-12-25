import { parseLevel } from './parser.ts';
import { applyMove } from './rules.ts';
import {
  DIR_DELTA,
  DIRECTIONS,
  Direction,
  GameState,
  getOneWayDir,
  LevelDef,
} from './types.ts';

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
  /** Optional exact upper bound on moves (prunes any state with g + h > maxMoves). */
  readonly maxMoves?: number;
  /** Skip solution replay diagnostics when only solvability / move count is needed. */
  readonly skipDiagnostics?: boolean;
}

const DIR_BIT: Record<Direction, number> = { N: 1, E: 2, S: 4, W: 8 };

/**
 * Compact canonical key for BFS deduplication.
 * Intentionally excludes activePlayerIndex, facing, and move count so
 * switching characters has zero cost and identical board configurations merge.
 */
export function hashGameState(state: GameState): string {
  let key = '';
  for (let i = 0; i < state.players.length; i++) {
    const p = state.players[i];
    if (i > 0) key += ',';
    key += p.exited ? 'X' : `${p.pos.x}:${p.pos.y}`;
  }

  key += '|';
  for (let i = 0; i < state.blocks.length; i++) {
    const b = state.blocks[i];
    if (i > 0) key += ',';
    const anchor = b.cells[0];
    key += `${b.id}@${anchor.x}:${anchor.y}`;
  }

  key += '|';
  for (let i = 0; i < state.turnstiles.length; i++) {
    if (i > 0) key += ',';
    key += state.turnstiles[i].arms.join('');
  }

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

/**
 * Precomputed zero-allocation state hasher tailored to a specific board.
 * Uses a single safe JS integer (`number`) when the packed bit width <= 52 bits,
 * and falls back seamlessly to an exact `bigint` for huge multi-piece boards.
 */
interface FastHasher {
  readonly useBigInt: boolean;
  hashNum(state: GameState): number;
  hashBig(state: GameState): bigint;
}

function makeFastStateHasher(initial: GameState): FastHasher {
  const w = initial.width;
  const gridSize = w * initial.height;
  const cellRadix = gridSize + 1;
  const cellBits = Math.ceil(Math.log2(cellRadix + 1));

  const blockIds = initial.blocks.map((b) => b.id);
  const pitIndices: number[] = [];
  for (let i = 0; i < initial.tiles.length; i++) {
    if (initial.tiles[i] === 'pit') pitIndices.push(i);
  }

  const totalBits =
    initial.players.length * cellBits +
    blockIds.length * cellBits +
    initial.turnstiles.length * 4 +
    pitIndices.length;

  const useBigInt = totalBits > 52;
  const bigCellRadix = BigInt(cellRadix);

  return {
    useBigInt,
    hashNum(state: GameState): number {
      let acc = 0;

      // Players
      for (let i = 0; i < state.players.length; i++) {
        const p = state.players[i];
        const v = p.exited ? gridSize : p.pos.y * w + p.pos.x;
        acc = acc * cellRadix + v;
      }

      // Blocks (preserve initial slot alignment even after blocks drop into pits)
      let bi = 0;
      const blocks = state.blocks;
      for (let i = 0; i < blockIds.length; i++) {
        const expectedId = blockIds[i];
        let v = gridSize;
        if (bi < blocks.length && blocks[bi].id === expectedId) {
          const anchor = blocks[bi].cells[0];
          v = anchor.y * w + anchor.x;
          bi++;
        }
        acc = acc * cellRadix + v;
      }

      // Turnstiles (4-bit arm mask)
      for (let i = 0; i < state.turnstiles.length; i++) {
        const arms = state.turnstiles[i].arms;
        let mask = 0;
        for (let a = 0; a < arms.length; a++) {
          mask |= DIR_BIT[arms[a]];
        }
        acc = acc * 16 + mask;
      }

      // Filled pits bitmask (only checks initial pit indices!)
      let pitMask = 0;
      for (let i = 0; i < pitIndices.length; i++) {
        if (state.tiles[pitIndices[i]] === 'filled_pit') {
          pitMask |= 1 << i;
        }
      }
      if (pitIndices.length > 0) {
        acc = acc * (1 << pitIndices.length) + pitMask;
      }

      return acc;
    },

    hashBig(state: GameState): bigint {
      let acc = 0n;

      for (let i = 0; i < state.players.length; i++) {
        const p = state.players[i];
        const v = BigInt(p.exited ? gridSize : p.pos.y * w + p.pos.x);
        acc = acc * bigCellRadix + v;
      }

      let bi = 0;
      const blocks = state.blocks;
      for (let i = 0; i < blockIds.length; i++) {
        const expectedId = blockIds[i];
        let v = BigInt(gridSize);
        if (bi < blocks.length && blocks[bi].id === expectedId) {
          const anchor = blocks[bi].cells[0];
          v = BigInt(anchor.y * w + anchor.x);
          bi++;
        }
        acc = acc * bigCellRadix + v;
      }

      for (let i = 0; i < state.turnstiles.length; i++) {
        const arms = state.turnstiles[i].arms;
        let mask = 0;
        for (let a = 0; a < arms.length; a++) {
          mask |= DIR_BIT[arms[a]];
        }
        acc = (acc << 4n) | BigInt(mask);
      }

      if (pitIndices.length > 0) {
        let pitMask = 0n;
        for (let i = 0; i < pitIndices.length; i++) {
          if (state.tiles[pitIndices[i]] === 'filled_pit') {
            pitMask |= 1n << BigInt(i);
          }
        }
        acc = (acc << BigInt(pitIndices.length)) | pitMask;
      }

      return acc;
    },
  };
}

/**
 * Precomputes an exact, 100% admissible lower bound `distToExit[cellIdx]`
 * (minimum player turns to reach the exit from every cell) via a single reverse BFS
 * over the optimistic static board graph (ignoring movable blocks, pits, and turnstile arms,
 * while modeling permanent walls, turnstile pivots, auto-glide chains, and revolving pass-throughs).
 */
export function computeExitDistanceTable(state: GameState): Int16Array {
  const w = state.width;
  const h = state.height;
  const n = w * h;
  const dist = new Int16Array(n);
  dist.fill(-1);

  const isBlocked = new Uint8Array(n);
  let exitIdx = -1;
  for (let i = 0; i < n; i++) {
    const t = state.tiles[i];
    if (t === 'wall') isBlocked[i] = 1;
    else if (t === 'exit') exitIdx = i;
  }
  if (exitIdx < 0) return dist;

  // Turnstile pivots never move; mark them impassable and mark adjacent cells of >=2-arm
  // turnstiles where a 2-tile revolving pass-through is physically possible.
  const revolvingZone = new Uint8Array(n);
  for (const t of state.turnstiles) {
    const pIdx = t.pivot.y * w + t.pivot.x;
    isBlocked[pIdx] = 1;
    if (t.arms.length >= 2) {
      for (let dIdx = 0; dIdx < DIRECTIONS.length; dIdx++) {
        const d = DIR_DELTA[DIRECTIONS[dIdx]];
        const ax = t.pivot.x + d.x;
        const ay = t.pivot.y + d.y;
        if (ax >= 0 && ax < w && ay >= 0 && ay < h) {
          revolvingZone[ay * w + ax] = 1;
        }
      }
    }
  }

  // Helper: resolve optimistic static auto-glide from `startIdx` along `dir`.
  const resolveStaticGlide = (startX: number, startY: number, dir: Direction): number => {
    const d = DIR_DELTA[dir];
    let cx = startX;
    let cy = startY;
    for (let step = 0; step < 16; step++) {
      const cIdx = cy * w + cx;
      const arrow = getOneWayDir(state.tiles[cIdx]);
      if (arrow === null) return cIdx;
      if (arrow !== dir) return -1;
      const nx = cx + d.x;
      const ny = cy + d.y;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) return -1;
      const nIdx = ny * w + nx;
      if (isBlocked[nIdx]) return -1;
      const nextArrow = getOneWayDir(state.tiles[nIdx]);
      if (nextArrow !== null && nextArrow !== dir) return -1;
      cx = nx;
      cy = ny;
    }
    return -1;
  };

  // Build reverse adjacency list so a single BFS from `exitIdx` fills `dist`.
  const revAdj: number[][] = Array.from({ length: n }, () => []);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = y * w + x;
      if (isBlocked[u] || u === exitIdx) continue;
      const uArrow = getOneWayDir(state.tiles[u]);

      for (let dIdx = 0; dIdx < DIRECTIONS.length; dIdx++) {
        const dir = DIRECTIONS[dIdx];
        if (uArrow !== null && uArrow !== dir) {
          // Cannot leave an arrow backwards (only relevant if spawned on an arrow)
          const dA = DIR_DELTA[uArrow];
          const dM = DIR_DELTA[dir];
          if (dA.x === -dM.x && dA.y === -dM.y) continue;
        }
        const d = DIR_DELTA[dir];
        const vx = x + d.x;
        const vy = y + d.y;
        if (vx < 0 || vx >= w || vy < 0 || vy >= h) continue;
        const v = vy * w + vx;
        if (isBlocked[v]) continue;

        const vArrow = getOneWayDir(state.tiles[v]);
        if (vArrow === null || vArrow === dir) {
          const landing = vArrow !== null ? resolveStaticGlide(vx, vy, dir) : v;
          if (landing >= 0 && landing !== u) {
            revAdj[landing].push(u);
          }

          // Revolving turnstile pass-through shortcut: 1 move from u across v to v + d
          if (revolvingZone[v]) {
            const wx = vx + d.x;
            const wy = vy + d.y;
            if (wx >= 0 && wx < w && wy >= 0 && wy < h) {
              const wIdx = wy * w + wx;
              if (!isBlocked[wIdx]) {
                const wArrow = getOneWayDir(state.tiles[wIdx]);
                if (wArrow === null || wArrow === dir) {
                  const passLanding = wArrow !== null ? resolveStaticGlide(wx, wy, dir) : wIdx;
                  if (passLanding >= 0 && passLanding !== u) {
                    revAdj[passLanding].push(u);
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  // Reverse BFS from exitIdx
  dist[exitIdx] = 0;
  const q = new Int32Array(n);
  let head = 0;
  let tail = 0;
  q[tail++] = exitIdx;

  while (head < tail) {
    const cur = q[head++];
    const nextDist = dist[cur] + 1;
    const preds = revAdj[cur];
    for (let i = 0; i < preds.length; i++) {
      const p = preds[i];
      if (dist[p] === -1) {
        dist[p] = nextDist;
        q[tail++] = p;
      }
    }
  }

  return dist;
}

/**
 * Admissible multi-player lower bound: sum of static min-moves-to-exit across all
 * non-exited players (since only 1 player moves per turn). Returns -1 if any player
 * is statically unreachable from the exit (provable dead-end).
 */
function computeHeuristic(state: GameState, distToExit: Int16Array): number {
  const w = state.width;
  let sum = 0;
  for (let i = 0; i < state.players.length; i++) {
    const p = state.players[i];
    if (p.exited) continue;
    const d = distToExit[p.pos.y * w + p.pos.x];
    if (d < 0) return -1;
    sum += d;
  }
  return sum;
}

interface SearchNode {
  state: GameState;
  g: number;
  parentIdx: number;
  step: SolverStep | null;
  keyNum: number;
  keyBig: bigint;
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
 * Exact-optimal A* solver with Dial's O(1) integer bucket queue, precomputed admissible
 * static exit-distance table, dead-end pruning, optional maxMoves depth bound, and
 * bit-packed zero-allocation state hashing.
 */
export function solveState(initialState: GameState, options: SolveOptions = {}): SolveResult {
  const maxStates = options.maxStates ?? 120_000;
  const maxMoves = options.maxMoves;
  const skipDiagnostics = options.skipDiagnostics ?? false;
  const startTime = performance.now();

  if (initialState.status === 'won') {
    return {
      solvable: true,
      exhausted: false,
      optimalMoves: 0,
      solution: [],
      statesExplored: 1,
      durationMs: performance.now() - startTime,
      diagnostics: skipDiagnostics ? null : analyzeSolution(initialState, []),
    };
  }

  const distToExit = computeExitDistanceTable(initialState);
  const initialH = computeHeuristic(initialState, distToExit);
  if (initialH < 0 || (maxMoves !== undefined && initialH > maxMoves)) {
    return {
      solvable: false,
      exhausted: false,
      optimalMoves: null,
      solution: null,
      statesExplored: 1,
      durationMs: performance.now() - startTime,
      diagnostics: null,
    };
  }

  const hasher = makeFastStateHasher(initialState);
  const bestGNum = hasher.useBigInt ? null : new Map<number, number>();
  const bestGBig = hasher.useBigInt ? new Map<bigint, number>() : null;

  const initKeyNum = bestGNum ? hasher.hashNum(initialState) : 0;
  const initKeyBig = bestGBig ? hasher.hashBig(initialState) : 0n;
  if (bestGNum) bestGNum.set(initKeyNum, 0);
  else bestGBig!.set(initKeyBig, 0);

  const nodes: SearchNode[] = [
    { state: initialState, g: 0, parentIdx: -1, step: null, keyNum: initKeyNum, keyBig: initKeyBig },
  ];
  const buckets: number[][] = [];
  buckets[initialH] = [0];
  let minF = initialH;
  let maxF = initialH;
  let exploredCount = 1;

  while (minF <= maxF) {
    const bucket = buckets[minF];
    if (!bucket || bucket.length === 0) {
      minF++;
      continue;
    }

    const currentIdx = bucket.pop()!;
    const node = nodes[currentIdx];

    // Skip stale entries superseded by a strictly shorter path
    const recordedG = bestGNum ? bestGNum.get(node.keyNum) : bestGBig!.get(node.keyBig);
    if (recordedG !== undefined && node.g > recordedG) {
      continue;
    }

    const state = node.state;
    const nextG = node.g + 1;

    if (maxMoves !== undefined && nextG > maxMoves) {
      continue;
    }

    for (let pIdx = 0; pIdx < state.players.length; pIdx++) {
      const player = state.players[pIdx];
      if (player.exited) continue;

      const activeState =
        state.activePlayerIndex === pIdx
          ? state
          : { ...state, activePlayerIndex: pIdx };

      for (let dIdx = 0; dIdx < DIRECTIONS.length; dIdx++) {
        const dir = DIRECTIONS[dIdx];
        const res = applyMove(activeState, dir, undefined, false);
        if (!res.moved) continue;

        const step: SolverStep = {
          playerIndex: pIdx,
          playerId: player.id,
          dir,
        };

        if (res.state.status === 'won') {
          const solution: SolverStep[] = [step];
          let cursor = currentIdx;
          while (cursor >= 0) {
            const cur = nodes[cursor];
            if (cur.step) solution.push(cur.step);
            cursor = cur.parentIdx;
          }
          solution.reverse();

          return {
            solvable: true,
            exhausted: false,
            optimalMoves: solution.length,
            solution,
            statesExplored: exploredCount,
            durationMs: performance.now() - startTime,
            diagnostics: skipDiagnostics ? null : analyzeSolution(initialState, solution),
          };
        }

        const nextH = computeHeuristic(res.state, distToExit);
        if (nextH < 0) continue; // Statically trapped dead-end
        const f = nextG + nextH;
        if (maxMoves !== undefined && f > maxMoves) continue;

        let keyNum = 0;
        let keyBig = 0n;
        let prevG: number | undefined;
        if (bestGNum) {
          keyNum = hasher.hashNum(res.state);
          prevG = bestGNum.get(keyNum);
        } else {
          keyBig = hasher.hashBig(res.state);
          prevG = bestGBig!.get(keyBig);
        }

        if (prevG === undefined || nextG < prevG) {
          if (bestGNum) bestGNum.set(keyNum, nextG);
          else bestGBig!.set(keyBig, nextG);

          if (prevG === undefined) {
            exploredCount++;
            if (exploredCount > maxStates) {
              return {
                solvable: false,
                exhausted: true,
                optimalMoves: null,
                solution: null,
                statesExplored: exploredCount,
                durationMs: performance.now() - startTime,
                diagnostics: null,
              };
            }
          }

          const nextIdx = nodes.length;
          nodes.push({ state: res.state, g: nextG, parentIdx: currentIdx, step, keyNum, keyBig });
          let targetBucket = buckets[f];
          if (!targetBucket) {
            targetBucket = [];
            buckets[f] = targetBucket;
          }
          targetBucket.push(nextIdx);
          if (f > maxF) maxF = f;
        }
      }
    }
  }

  return {
    solvable: false,
    exhausted: false,
    optimalMoves: null,
    solution: null,
    statesExplored: exploredCount,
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
