import { parseLevel } from './parser.ts';
import { applyMove, tileAt } from './rules.ts';
import { solveLevel, SolveOptions, SolveResult } from './solver.ts';
import { DIR_DELTA, Direction, getOneWayDir, LevelDef } from './types.ts';

export interface PuzzleAnalysis {
  readonly solvable: boolean;
  readonly exhausted: boolean;
  readonly optimalMoves: number;
  readonly statesExplored: number;
  readonly actionMoves: number;
  readonly actionDensity: number;
  readonly blockPushes: number;
  readonly blockDrops: number;
  readonly multiDirBlocks: number;
  readonly overhangEvents: number;
  readonly turnstileSpins: number;
  readonly linkedSpins: number;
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

export interface AnalyzeOptions extends SolveOptions {
  /** Also test whether linkGroups / one-way arrows strictly affect optimal solution. */
  readonly checkEssentiality?: boolean;
}

export function analyzeLevel(level: LevelDef, options: AnalyzeOptions = {}): PuzzleAnalysis {
  const maxStates = options.maxStates ?? 40_000;
  const solveResult = solveLevel(level, { maxStates });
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
      multiDirBlocks: 0,
      overhangEvents: 0,
      turnstileSpins: 0,
      linkedSpins: 0,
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
    for (const ev of res.events) {
      if (ev.type === 'block_push') {
        blockPushes++;
        stepHasAction = true;
        const set = blockDirs.get(ev.blockId) ?? new Set<Direction>();
        set.add(ev.dir);
        blockDirs.set(ev.blockId, set);
        for (const c of ev.toCells) {
          if (getOneWayDir(tileAt(activeState, c)) !== null) {
            oneWayCrossings++;
            crossedOneWayKeys.add(`${c.x},${c.y}`);
          }
        }
      } else if (ev.type === 'block_drop') {
        blockDrops++;
        stepHasAction = true;
      } else if (ev.type === 'turnstile_rotate') {
        rotEventsThisStep++;
        stepHasAction = true;
        turnstileCounts.set(ev.turnstileId, (turnstileCounts.get(ev.turnstileId) ?? 0) + 1);
      } else if (ev.type === 'player_move') {
        if (ev.passThrough) {
          revolvingPasses++;
          stepHasAction = true;
        }
        if (getOneWayDir(tileAt(activeState, ev.to)) !== null) {
          oneWayCrossings++;
          crossedOneWayKeys.add(`${ev.to.x},${ev.to.y}`);
          stepHasAction = true;
        }
        if (ev.passThrough && getOneWayDir(tileAt(activeState, ev.passThrough)) !== null) {
          oneWayCrossings++;
          crossedOneWayKeys.add(`${ev.passThrough.x},${ev.passThrough.y}`);
          stepHasAction = true;
        }
      }
    }

    if (rotEventsThisStep > 0) {
      turnstileSpins++;
      if (rotEventsThisStep >= 2) linkedSpins++;
    }

    // Check if any surviving multi-tile block is currently overhanging a pit
    for (const b of res.state.blocks) {
      if (b.cells.length > 1 && b.cells.some((c) => tileAt(res.state, c) === 'pit')) {
        overhangEvents++;
        stepHasAction = true;
        break;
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

  if (options.checkEssentiality) {
    // Check if removing linkGroups changes optimalMoves or breaks the intended constraint
    const hasLinked = (level.turnstiles ?? []).some((t) => t.linkGroup !== undefined);
    if (hasLinked && linkedSpins > 0) {
      const unlinked: LevelDef = {
        ...level,
        turnstiles: level.turnstiles?.map((t) => ({ x: t.x, y: t.y, arms: t.arms })),
      };
      const unlinkedRes = solveLevel(unlinked, { maxStates: Math.min(maxStates, 25_000) });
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

        const asFloorGrid = level.grid.map((row, y) =>
          y === ay ? row.slice(0, ax) + '.' + row.slice(ax + 1) : row,
        );
        const asFloorRes = solveLevel(
          { ...level, grid: asFloorGrid },
          { maxStates: Math.min(maxStates, 20_000) },
        );
        const blocksShortcut =
          asFloorRes.solvable &&
          asFloorRes.optimalMoves !== null &&
          asFloorRes.optimalMoves <= optimalMoves - 2;
        if (!blocksShortcut) continue;

        const asWallGrid = level.grid.map((row, y) =>
          y === ay ? row.slice(0, ax) + '#' + row.slice(ax + 1) : row,
        );
        const asWallRes = solveLevel(
          { ...level, grid: asWallGrid },
          { maxStates: Math.min(maxStates, 20_000) },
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
      : optimalMoves <= 34
        ? 14 + (optimalMoves - 8) * 0.75
        : Math.max(10, 33 - (optimalMoves - 34) * 0.9);

  let interestingness =
    moveSweetSpot +
    actionDensity * 30 +
    Math.min(18, logStates * 1.45) +
    multiDirBlocks * 10 +
    multiSpinTurnstiles * 9 +
    Math.min(12, overhangEvents * 4) +
    Math.min(14, linkedSpins * 4.5) +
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
    (overhangEvents > 0 ? 5 : 0) +
    (linkEssential ? 7 : 0) +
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
    multiDirBlocks,
    overhangEvents,
    turnstileSpins,
    linkedSpins,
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
    interestingness,
    difficulty,
    solveResult,
  };
}
