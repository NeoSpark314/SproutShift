import { parseLevel } from './parser.ts';
import { applyMove, tileAt } from './rules.ts';
import { hashGameState, solveLevel, SolveOptions, SolveResult, solveState } from './solver.ts';
import { DIR_DELTA, Direction, DIRECTIONS, GameState, getOneWayDir, LevelDef } from './types.ts';

export interface PuzzleAnalysis {
  readonly solvable: boolean;
  readonly exhausted: boolean;
  readonly optimalMoves: number;
  readonly statesExplored: number;
  readonly actionMoves: number;
  readonly actionDensity: number;
  readonly blockPushes: number;
  readonly blockDrops: number;
  readonly multiTileDrops: number;
  readonly multiDirBlocks: number;
  readonly overhangEvents: number;
  readonly turnstileSpins: number;
  readonly linkedSpins: number;
  readonly distinctLinkGroupsUsed: number;
  readonly multiSpinTurnstiles: number;
  readonly revolvingPasses: number;
  readonly oneWayCrossings: number;
  readonly distinctOneWaysCrossed: number;
  readonly totalOneWayTiles: number;
  readonly forcedSwitches: number;
  readonly unusedBlocks: number;
  readonly unusedTurnstiles: number;
  readonly symmetryScore: number;
  readonly chunkinessScore: number;
  readonly aestheticScore: number;
  readonly linkEssential: boolean;
  readonly oneWayEssential: boolean;
  /** True if ALL players can reach the exit by plain walking (no block pushes or turnstile rotations). */
  readonly walkOnlyBypass: boolean;
  /** For multi-sprout levels: true if at least one sprout CANNOT reach the exit without the other's help. */
  readonly coopRequired: boolean;
  readonly interestingness: number;
  readonly difficulty: number;
  readonly solveResult: SolveResult;
}

function computeSymmetryAndChunkiness(level: LevelDef): {
  symmetryScore: number;
  chunkinessScore: number;
} {
  const state = parseLevel(level);
  const w = state.width;
  const h = state.height;
  const isWall = (x: number, y: number): boolean =>
    x < 0 || x >= w || y < 0 || y >= h || state.tiles[y * w + x] === 'wall';

  // Compare bilateral X symmetry and bilateral Y symmetry on interior grid
  let hMatch = 0;
  let vMatch = 0;
  let total = 0;
  let interiorWalls = 0;
  let isolatedWalls = 0;

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      total++;
      const wall = isWall(x, y);
      if (wall === isWall(w - 1 - x, y)) hMatch++;
      if (wall === isWall(x, h - 1 - y)) vMatch++;

      if (wall) {
        interiorWalls++;
        const neighbors =
          (isWall(x - 1, y) ? 1 : 0) +
          (isWall(x + 1, y) ? 1 : 0) +
          (isWall(x, y - 1) ? 1 : 0) +
          (isWall(x, y + 1) ? 1 : 0);
        if (neighbors === 0) isolatedWalls++;
      }
    }
  }

  const symmetryScore = total > 0 ? Math.max(hMatch, vMatch) / total : 1;
  const chunkinessScore =
    interiorWalls === 0 ? 1 : Math.max(0, 1 - (isolatedWalls / interiorWalls) * 0.85);

  return { symmetryScore, chunkinessScore };
}

/**
 * Ultra-fast static reachability check for a single sprout on the frozen initial board
 * (walls, pits, blocks, turnstile pivots & arms are all treated as solid).
 * Returns true iff the sprout can reach the exit solely by walking / auto-gliding.
 */
function canPlayerWalkToExitStatic(initial: GameState, playerIdx: number): boolean {
  const player = initial.players[playerIdx];
  if (!player || player.exited) return true;

  const w = initial.width;
  const h = initial.height;
  const n = w * h;
  const solid = new Uint8Array(n);

  for (let i = 0; i < n; i++) {
    const t = initial.tiles[i];
    if (t === 'wall' || t === 'pit') solid[i] = 1;
  }
  for (const b of initial.blocks) {
    for (const c of b.cells) solid[c.y * w + c.x] = 1;
  }
  for (const t of initial.turnstiles) {
    solid[t.pivot.y * w + t.pivot.x] = 1;
    for (const a of t.arms) {
      const ax = t.pivot.x + DIR_DELTA[a].x;
      const ay = t.pivot.y + DIR_DELTA[a].y;
      if (ax >= 0 && ax < w && ay >= 0 && ay < h) solid[ay * w + ax] = 1;
    }
  }

  const startIdx = player.pos.y * w + player.pos.x;
  const visited = new Uint8Array(n);
  visited[startIdx] = 1;
  const q = new Int32Array(n);
  let head = 0;
  let tail = 0;
  q[tail++] = startIdx;

  while (head < tail) {
    const u = q[head++];
    const ux = u % w;
    const uy = (u - ux) / w;
    const uArrow = getOneWayDir(initial.tiles[u]);

    for (let dIdx = 0; dIdx < DIRECTIONS.length; dIdx++) {
      const dir = DIRECTIONS[dIdx];
      const d = DIR_DELTA[dir];
      if (uArrow !== null) {
        const dA = DIR_DELTA[uArrow];
        if (dA.x === -d.x && dA.y === -d.y) continue;
      }
      const nx = ux + d.x;
      const ny = uy + d.y;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const v = ny * w + nx;
      if (solid[v]) continue;

      const vArrow = getOneWayDir(initial.tiles[v]);
      if (vArrow !== null && vArrow !== dir) continue;

      // Resolve static auto-glide chain along `dir`
      let landing = v;
      if (vArrow !== null) {
        let cx = nx;
        let cy = ny;
        let ok = false;
        for (let step = 0; step < 16; step++) {
          const cIdx = cy * w + cx;
          const arrow = getOneWayDir(initial.tiles[cIdx]);
          if (arrow === null) {
            landing = cIdx;
            ok = true;
            break;
          }
          if (arrow !== dir) break;
          const gx = cx + d.x;
          const gy = cy + d.y;
          if (gx < 0 || gx >= w || gy < 0 || gy >= h) break;
          const gIdx = gy * w + gx;
          if (solid[gIdx]) break;
          const gArrow = getOneWayDir(initial.tiles[gIdx]);
          if (gArrow !== null && gArrow !== dir) break;
          if (gIdx === u) break;
          cx = gx;
          cy = gy;
        }
        if (!ok) continue;
      }

      if (initial.tiles[landing] === 'exit') return true;
      if (!visited[landing]) {
        visited[landing] = 1;
        q[tail++] = landing;
      }
    }
  }

  return false;
}

/**
 * Returns true if the level can be solved using ONLY plain walking / auto-gliding,
 * without pushing any block or rotating any turnstile.
 */
export function hasWalkOnlyBypass(level: LevelDef, maxStates = 15_000): boolean {
  const initial = parseLevel(level);
  if (initial.status === 'won') return true;

  // Fast 5-microsecond per-player static reachability filter:
  // if ANY sprout cannot reach the exit on the frozen board, walk-only bypass is impossible.
  for (let i = 0; i < initial.players.length; i++) {
    if (!canPlayerWalkToExitStatic(initial, i)) return false;
  }
  // For single-sprout levels, static reachability is both necessary and sufficient!
  if (initial.players.length === 1) return true;

  const visited = new Set<string>([hashGameState(initial)]);
  const queue: GameState[] = [initial];
  let head = 0;

  while (head < queue.length) {
    const state = queue[head++];
    for (let pIdx = 0; pIdx < state.players.length; pIdx++) {
      if (state.players[pIdx].exited) continue;
      const active =
        state.activePlayerIndex === pIdx ? state : { ...state, activePlayerIndex: pIdx };
      for (let dIdx = 0; dIdx < DIRECTIONS.length; dIdx++) {
        const res = applyMove(active, DIRECTIONS[dIdx]);
        if (!res.moved) continue;
        // Disallow any mechanic interaction (block push or turnstile rotation)
        if (
          res.events.some((e) => e.type === 'block_push' || e.type === 'turnstile_rotate')
        ) {
          continue;
        }
        if (res.state.status === 'won') return true;
        const key = hashGameState(res.state);
        if (!visited.has(key)) {
          visited.add(key);
          if (visited.size > maxStates) return false;
          queue.push(res.state);
        }
      }
    }
  }
  return false;
}

/**
 * For multi-character levels, checks whether at least one sprout is strictly unable to reach
 * the exit solo (i.e. removing the other sprout makes it unsolvable).
 */
export function checkCoopRequired(level: LevelDef, maxStates = 25_000): boolean {
  const initial = parseLevel(level);
  if (initial.players.length < 2) return false;

  for (let i = 0; i < initial.players.length; i++) {
    const soloState: GameState = {
      ...initial,
      players: [initial.players[i]],
      activePlayerIndex: 0,
    };
    const soloRes = solveState(soloState, { maxStates, skipDiagnostics: true });
    if (!soloRes.solvable && !soloRes.exhausted) {
      return true;
    }
  }
  return false;
}

/**
 * Ensures no single pushable block or turnstile can simply be frozen solid as a wall
 * while still leaving the puzzle solvable (prevents optional "shortcut-only" pieces).
 */
export function hasOptionalMechanismBypass(level: LevelDef, maxStates = 20_000): boolean {
  const initial = parseLevel(level);
  if (initial.blocks.length === 0 && initial.turnstiles.length === 0) return false;
  if (hasWalkOnlyBypass(level, maxStates)) return true;

  // Test freezing each turnstile group (all members of a linkGroup, or a single unlinked turnstile)
  const testedGroups = new Set<string>();
  for (const t of initial.turnstiles) {
    const groupKey = t.linkGroup !== undefined ? `G${t.linkGroup}` : t.id;
    if (testedGroups.has(groupKey)) continue;
    testedGroups.add(groupKey);

    const groupMembers =
      t.linkGroup !== undefined
        ? initial.turnstiles.filter((x) => x.linkGroup === t.linkGroup)
        : [t];
    const memberIds = new Set(groupMembers.map((x) => x.id));

    const tiles = [...initial.tiles];
    for (const m of groupMembers) {
      tiles[m.pivot.y * initial.width + m.pivot.x] = 'wall';
      for (const a of m.arms) {
        const ax = m.pivot.x + DIR_DELTA[a].x;
        const ay = m.pivot.y + DIR_DELTA[a].y;
        if (ax >= 0 && ax < initial.width && ay >= 0 && ay < initial.height) {
          tiles[ay * initial.width + ax] = 'wall';
        }
      }
    }
    const frozenState: GameState = {
      ...initial,
      tiles,
      turnstiles: initial.turnstiles.filter((x) => !memberIds.has(x.id)),
    };
    const frozenRes = solveState(frozenState, { maxStates, skipDiagnostics: true });
    if (frozenRes.solvable) {
      return true;
    }
  }

  // Test freezing each block as solid walls
  for (const b of initial.blocks) {
    const tiles = [...initial.tiles];
    for (const c of b.cells) {
      tiles[c.y * initial.width + c.x] = 'wall';
    }
    const frozenState: GameState = {
      ...initial,
      tiles,
      blocks: initial.blocks.filter((x) => x.id !== b.id),
    };
    const frozenRes = solveState(frozenState, { maxStates, skipDiagnostics: true });
    if (frozenRes.solvable) {
      return true;
    }
  }

  return false;
}

export interface AnalyzeOptions extends SolveOptions {
  /** Also test whether linkGroups / one-way arrows strictly affect optimal solution. */
  readonly checkEssentiality?: boolean;
}

export function analyzeLevel(level: LevelDef, options: AnalyzeOptions = {}): PuzzleAnalysis {
  const maxStates = options.maxStates ?? 40_000;
  const solveResult = solveLevel(level, {
    maxStates,
    ...(options.maxMoves !== undefined ? { maxMoves: options.maxMoves } : {}),
  });
  const { symmetryScore, chunkinessScore } = computeSymmetryAndChunkiness(level);
  const aestheticScore = Math.round((symmetryScore * 0.55 + chunkinessScore * 0.45) * 100);

  if (!solveResult.solvable || !solveResult.solution || solveResult.optimalMoves === null) {
    return {
      solvable: false,
      exhausted: solveResult.exhausted,
      optimalMoves: 0,
      statesExplored: solveResult.statesExplored,
      actionMoves: 0,
      actionDensity: 0,
      blockPushes: 0,
      blockDrops: 0,
      multiTileDrops: 0,
      multiDirBlocks: 0,
      overhangEvents: 0,
      turnstileSpins: 0,
      linkedSpins: 0,
      distinctLinkGroupsUsed: 0,
      multiSpinTurnstiles: 0,
      revolvingPasses: 0,
      oneWayCrossings: 0,
      distinctOneWaysCrossed: 0,
      totalOneWayTiles: 0,
      forcedSwitches: 0,
      unusedBlocks: 0,
      unusedTurnstiles: 0,
      symmetryScore,
      chunkinessScore,
      aestheticScore,
      linkEssential: false,
      oneWayEssential: false,
      walkOnlyBypass: false,
      coopRequired: false,
      interestingness: 0,
      difficulty: 0,
      solveResult,
    };
  }

  let state = parseLevel(level);
  const solution = solveResult.solution;
  let actionMoves = 0;
  let blockPushes = 0;
  let blockDrops = 0;
  let multiTileDrops = 0;
  let overhangEvents = 0;
  let turnstileSpins = 0;
  let linkedSpins = 0;
  let revolvingPasses = 0;
  let oneWayCrossings = 0;
  let forcedSwitches = 0;

  const crossedOneWayKeys = new Set<string>();
  const totalOneWayTiles = state.tiles.filter((t) => getOneWayDir(t) !== null).length;

  const blockDirs = new Map<string, Set<Direction>>();
  const turnstileCounts = new Map<string, number>();
  const usedLinkGroups = new Set<number>();
  let lastPlayerIndex = state.activePlayerIndex;

  for (let i = 0; i < solution.length; i++) {
    const step = solution[i];
    let switched = false;
    if (i > 0 && step.playerIndex !== lastPlayerIndex && !state.players[lastPlayerIndex]?.exited) {
      forcedSwitches++;
      switched = true;
    }
    lastPlayerIndex = step.playerIndex;

    const activeState =
      state.activePlayerIndex === step.playerIndex
        ? state
        : { ...state, activePlayerIndex: step.playerIndex };
    const res = applyMove(activeState, step.dir);
    let stepHasAction = switched;

    let rotEventsThisStep = 0;
    let pushedBlockId: string | null = null;
    for (const ev of res.events) {
      if (ev.type === 'block_push') {
        blockPushes++;
        pushedBlockId = ev.blockId;
        stepHasAction = true;
        const set = blockDirs.get(ev.blockId) ?? new Set<Direction>();
        set.add(ev.dir);
        blockDirs.set(ev.blockId, set);
        if (ev.glidedTiles) {
          for (const c of ev.glidedTiles) {
            oneWayCrossings++;
            crossedOneWayKeys.add(`${c.x},${c.y}`);
          }
        }
      } else if (ev.type === 'block_drop') {
        blockDrops++;
        if (ev.cells.length >= 2) multiTileDrops++;
        stepHasAction = true;
      } else if (ev.type === 'turnstile_rotate') {
        rotEventsThisStep++;
        stepHasAction = true;
        turnstileCounts.set(ev.turnstileId, (turnstileCounts.get(ev.turnstileId) ?? 0) + 1);
        const ts = activeState.turnstiles.find((t) => t.id === ev.turnstileId);
        if (ts?.linkGroup !== undefined) usedLinkGroups.add(ts.linkGroup);
      } else if (ev.type === 'player_move') {
        if (ev.passThrough && !ev.glidedTiles?.length) {
          revolvingPasses++;
          stepHasAction = true;
        }
        if (ev.glidedTiles && ev.glidedTiles.length > 0) {
          for (const c of ev.glidedTiles) {
            oneWayCrossings++;
            crossedOneWayKeys.add(`${c.x},${c.y}`);
          }
          stepHasAction = true;
        }
      }
    }

    if (rotEventsThisStep > 0) {
      turnstileSpins++;
      if (rotEventsThisStep >= 2) linkedSpins++;
    }

    // Count overhang only when a pushed multi-tile block actively overhangs a pit
    if (pushedBlockId !== null) {
      const pushed = res.state.blocks.find((b) => b.id === pushedBlockId);
      if (pushed && pushed.cells.length > 1 && pushed.cells.some((c) => tileAt(res.state, c) === 'pit')) {
        overhangEvents++;
        stepHasAction = true;
      }
    }

    if (stepHasAction) actionMoves++;
    state = res.state;
  }

  const optimalMoves = solveResult.optimalMoves;
  const actionDensity = optimalMoves > 0 ? actionMoves / optimalMoves : 0;
  const multiDirBlocks = [...blockDirs.values()].filter((s) => s.size >= 2).length;
  const multiSpinTurnstiles = [...turnstileCounts.values()].filter((c) => c >= 2).length;
  const unusedBlocks = solveResult.diagnostics?.unusedBlocks.length ?? 0;
  const unusedTurnstiles = solveResult.diagnostics?.unusedTurnstiles.length ?? 0;

  let linkEssential = false;
  let oneWayEssential = false;
  let walkOnlyBypass = false;
  let coopRequired = false;

  if (options.checkEssentiality) {
    walkOnlyBypass = hasWalkOnlyBypass(level, Math.min(maxStates, 15_000));
    if (parseLevel(level).players.length >= 2) {
      coopRequired = checkCoopRequired(level, Math.min(maxStates, 25_000));
    }
    // Check if removing linkGroups changes optimalMoves or breaks the intended constraint
    const hasLinked = (level.turnstiles ?? []).some((t) => t.linkGroup !== undefined);
    if (hasLinked && linkedSpins > 0) {
      const unlinked: LevelDef = {
        ...level,
        turnstiles: level.turnstiles?.map((t) => ({ x: t.x, y: t.y, arms: t.arms })),
      };
      const unlinkedRes = solveLevel(unlinked, {
        maxStates: Math.min(maxStates, 25_000),
        maxMoves: optimalMoves + 1,
        skipDiagnostics: true,
      });
      if (
        !unlinkedRes.solvable ||
        unlinkedRes.optimalMoves === null ||
        Math.abs(unlinkedRes.optimalMoves - optimalMoves) >= 2
      ) {
        linkEssential = true;
      }
    }

    // Strict Two-Sided One-Way Essentiality:
    // An arrow tile is genuinely purposeful ONLY if:
    //  1) It is actually crossed along the optimal path (never an untouched wall-impersonator!)
    //  2) Its entry & exit tiles are not solid walls (connects two real walkable spaces)
    //  3) Replacing it with floor '.' strictly shortens the optimal solution (blocking direction matters)
    //  4) Replacing it with wall '#' makes the puzzle unsolvable or strictly longer (passable direction matters)
    if (crossedOneWayKeys.size > 0) {
      const initial = parseLevel(level);
      let foundGenuineValve = false;

      for (const key of crossedOneWayKeys) {
        const [xs, ys] = key.split(',');
        const ax = Number(xs);
        const ay = Number(ys);
        const dir = getOneWayDir(tileAt(initial, { x: ax, y: ay }));
        if (!dir) continue;
        const d = DIR_DELTA[dir];
        const prevTile = tileAt(initial, { x: ax - d.x, y: ay - d.y });
        const nextTile = tileAt(initial, { x: ax + d.x, y: ay + d.y });
        if (prevTile === 'wall' || nextTile === 'wall') continue;

        // Under auto-glide, crossing '>' costs 1 move instead of 2 floor steps;
        // so ANY strict shortening when replacing '>' with '.' guarantees a real >=2-tile backward shortcut!
        const asFloorGrid = level.grid.map((row, y) =>
          y === ay ? row.slice(0, ax) + '.' + row.slice(ax + 1) : row,
        );
        const asFloorRes = solveLevel(
          { ...level, grid: asFloorGrid },
          {
            maxStates: Math.min(maxStates, 20_000),
            maxMoves: optimalMoves - 1,
            skipDiagnostics: true,
          },
        );
        const blocksShortcut =
          asFloorRes.solvable &&
          asFloorRes.optimalMoves !== null &&
          asFloorRes.optimalMoves < optimalMoves;
        if (!blocksShortcut) continue;

        const asWallGrid = level.grid.map((row, y) =>
          y === ay ? row.slice(0, ax) + '#' + row.slice(ax + 1) : row,
        );
        const asWallRes = solveLevel(
          { ...level, grid: asWallGrid },
          {
            maxStates: Math.min(maxStates, 20_000),
            maxMoves: optimalMoves,
            skipDiagnostics: true,
          },
        );
        const passageNeeded =
          !asWallRes.solvable ||
          asWallRes.optimalMoves === null ||
          asWallRes.optimalMoves > optimalMoves;

        if (passageNeeded) {
          foundGenuineValve = true;
          break;
        }
      }

      oneWayEssential = foundGenuineValve;
    }
  }

  // Interestingness score: rewards dense, synergistic, visually pleasing puzzles without bloat
  const logStates = Math.log2(Math.max(2, solveResult.statesExplored));
  const moveSweetSpot =
    optimalMoves < 8
      ? optimalMoves * 1.2
      : optimalMoves <= 50
        ? 14 + (optimalMoves - 8) * 0.65
        : Math.max(18, 41.3 - (optimalMoves - 50) * 0.7);

  const distinctLinkGroupsUsed = usedLinkGroups.size;
  const blockDropBonus = blockDrops >= 2 ? 18 + Math.min(8, (blockDrops - 2) * 4) : blockDrops * 5;
  let interestingness =
    moveSweetSpot +
    actionDensity * 30 +
    Math.min(18, logStates * 1.45) +
    blockDropBonus +
    Math.min(16, multiTileDrops * 9) +
    multiDirBlocks * 11 +
    multiSpinTurnstiles * 9 +
    Math.min(12, overhangEvents * 5) +
    Math.min(14, linkedSpins * 4.5) +
    (distinctLinkGroupsUsed >= 2 ? 16 : 0) +
    Math.min(10, revolvingPasses * 3.5) +
    Math.min(10, oneWayCrossings * 3) +
    Math.min(18, forcedSwitches * 6.5) +
    (linkEssential ? 18 : 0) +
    (oneWayEssential ? 16 : 0) +
    symmetryScore * 14 +
    chunkinessScore * 10 -
    unusedBlocks * 25 -
    unusedTurnstiles * 25;

  interestingness = Math.round(interestingness * 10) / 10;

  // Estimated difficulty (1..99) for smooth monotonic sorting across all mechanics
  const rawDifficulty =
    optimalMoves * 1.15 +
    Math.log10(Math.max(10, solveResult.statesExplored)) * 9 +
    Math.min(14, multiDirBlocks * 6) +
    Math.min(12, multiSpinTurnstiles * 5) +
    Math.min(16, forcedSwitches * 3.5) +
    (blockDrops >= 2 ? 6 : 0) +
    (multiTileDrops >= 1 ? 5 : 0) +
    (overhangEvents > 0 ? 5 : 0) +
    (linkEssential ? 7 : 0) +
    (distinctLinkGroupsUsed >= 2 ? 7 : 0) +
    (oneWayEssential ? 6 : 0) -
    10;
  const difficulty = Math.max(1, Math.min(99, Math.round(rawDifficulty)));

  return {
    solvable: true,
    exhausted: false,
    optimalMoves,
    statesExplored: solveResult.statesExplored,
    actionMoves,
    actionDensity,
    blockPushes,
    blockDrops,
    multiTileDrops,
    multiDirBlocks,
    overhangEvents,
    turnstileSpins,
    linkedSpins,
    distinctLinkGroupsUsed,
    multiSpinTurnstiles,
    revolvingPasses,
    oneWayCrossings,
    distinctOneWaysCrossed: crossedOneWayKeys.size,
    totalOneWayTiles,
    forcedSwitches,
    unusedBlocks,
    unusedTurnstiles,
    symmetryScore,
    chunkinessScore,
    aestheticScore,
    linkEssential,
    oneWayEssential,
    walkOnlyBypass,
    coopRequired,
    interestingness,
    difficulty,
    solveResult,
  };
}
