import { parseLevel, serializeStateToLevel } from '../../src/engine/parser.ts';
import { applyMove, tileAt } from '../../src/engine/rules.ts';
import { solveLevel } from '../../src/engine/solver.ts';
import {
  DIR_DELTA,
  DIRECTIONS,
  GameState,
  LevelDef,
  Pos,
  rotateDir,
  TileType,
} from '../../src/engine/types.ts';
import {
  cloneGrid,
  gridToStrings,
  isSensibleArrowSpot,
  ONEWAY_CHARS,
} from './config.ts';

export function traceUsedCells(level: LevelDef): {
  crossedOneWays: Set<string>;
  activePits: Set<string>;
} {
  const crossedOneWays = new Set<string>();
  const activePits = new Set<string>();
  const solved = solveLevel(level, { maxStates: 45_000 });
  if (!solved.solvable || !solved.solution) return { crossedOneWays, activePits };

  let state = parseLevel(level);
  const markTurnstilePits = (st: GameState): void => {
    for (const t of st.turnstiles) {
      for (const a of t.arms) {
        const ax = t.pivot.x + DIR_DELTA[a].x;
        const ay = t.pivot.y + DIR_DELTA[a].y;
        if (tileAt(st, { x: ax, y: ay }) === 'pit') activePits.add(`${ax},${ay}`);
      }
    }
  };
  markTurnstilePits(state);

  for (const step of solved.solution) {
    const active =
      state.activePlayerIndex === step.playerIndex
        ? state
        : { ...state, activePlayerIndex: step.playerIndex };
    const res = applyMove(active, step.dir);
    for (const ev of res.events) {
      if (ev.type === 'player_move') {
        if (ev.glidedTiles) {
          for (const gt of ev.glidedTiles) crossedOneWays.add(`${gt.x},${gt.y}`);
        }
      } else if (ev.type === 'block_push') {
        if (ev.glidedTiles) {
          for (const gt of ev.glidedTiles) crossedOneWays.add(`${gt.x},${gt.y}`);
        }
        for (const c of ev.toCells) {
          if (tileAt(active, c) === 'pit') activePits.add(`${c.x},${c.y}`);
        }
      } else if (ev.type === 'block_drop') {
        for (const c of ev.cells) activePits.add(`${c.x},${c.y}`);
      } else if (ev.type === 'turnstile_rotate') {
        for (const a of ev.fromArms) {
          const nextA = rotateDir(a, ev.rotation);
          const corner = {
            x: ev.pivot.x + DIR_DELTA[a].x + DIR_DELTA[nextA].x,
            y: ev.pivot.y + DIR_DELTA[a].y + DIR_DELTA[nextA].y,
          };
          const dest = { x: ev.pivot.x + DIR_DELTA[nextA].x, y: ev.pivot.y + DIR_DELTA[nextA].y };
          if (tileAt(active, corner) === 'pit') activePits.add(`${corner.x},${corner.y}`);
          if (tileAt(active, dest) === 'pit') activePits.add(`${dest.x},${dest.y}`);
        }
      }
    }
    state = res.state;
  }

  return { crossedOneWays, activePits };
}

export function sculptAndPrune(level: LevelDef, maxStates = 45_000): LevelDef {
  let current = level;
  let solved = solveLevel(current, { maxStates });
  if (!solved.solvable || solved.optimalMoves === null) return current;

  // 1. Remove unused blocks and turnstiles
  if (
    solved.diagnostics &&
    (solved.diagnostics.unusedBlocks.length > 0 || solved.diagnostics.unusedTurnstiles.length > 0)
  ) {
    const unusedB = new Set(solved.diagnostics.unusedBlocks);
    const unusedT = new Set(solved.diagnostics.unusedTurnstiles);
    const st = parseLevel(current);
    const prunedState: GameState = {
      ...st,
      blocks: st.blocks.filter((b) => !unusedB.has(b.id)),
      turnstiles: st.turnstiles.filter((t) => !unusedT.has(t.id)),
    };
    const groupCounts = new Map<number, number>();
    for (const t of prunedState.turnstiles) {
      if (t.linkGroup !== undefined) {
        groupCounts.set(t.linkGroup, (groupCounts.get(t.linkGroup) ?? 0) + 1);
      }
    }
    const cleanTurnstiles = prunedState.turnstiles.map((t) =>
      t.linkGroup !== undefined && (groupCounts.get(t.linkGroup) ?? 0) < 2
        ? { id: t.id, pivot: t.pivot, arms: t.arms }
        : t,
    );
    const candidate = serializeStateToLevel(
      { ...prunedState, turnstiles: cleanTurnstiles },
      { id: current.id, world: current.world, name: current.name },
    );
    const check = solveLevel(candidate, { maxStates });
    if (check.solvable && check.optimalMoves !== null) {
      current = candidate;
      solved = check;
    }
  }

  // 2. Two-Sided One-Way Arrow Pruning
  {
    const g = cloneGrid(current.grid);
    const { crossedOneWays } = traceUsedCells(current);

    for (let y = 1; y < g.length - 1; y++) {
      for (let x = 1; x < g[0].length - 1; x++) {
        const ch = g[y][x];
        if (!ONEWAY_CHARS.includes(ch)) continue;
        const curMoves = solved.optimalMoves ?? 0;

        const isCrossed = crossedOneWays.has(`${x},${y}`);
        const sensible = isSensibleArrowSpot(g, x, y, ch);

        g[y][x] = '.';
        const asFloor = solveLevel(
          { ...current, grid: gridToStrings(g) },
          { maxStates: 20_000, maxMoves: curMoves + 4, skipDiagnostics: true },
        );
        if (asFloor.solvable && asFloor.optimalMoves !== null && asFloor.optimalMoves >= curMoves) {
          current = { ...current, grid: gridToStrings(g) };
          solved = asFloor;
          continue;
        }

        g[y][x] = '#';
        const asWall = solveLevel(
          { ...current, grid: gridToStrings(g) },
          { maxStates: 20_000, maxMoves: curMoves, skipDiagnostics: true },
        );
        if (
          asWall.solvable &&
          asWall.optimalMoves !== null &&
          asWall.optimalMoves === curMoves
        ) {
          current = { ...current, grid: gridToStrings(g) };
          solved = asWall;
          continue;
        }

        if (!isCrossed || !sensible) {
          if (asWall.solvable && asWall.optimalMoves !== null) {
            current = { ...current, grid: gridToStrings(g) };
            solved = asWall;
            continue;
          }
          g[y][x] = '.';
          if (asFloor.solvable && asFloor.optimalMoves !== null) {
            current = { ...current, grid: gridToStrings(g) };
            solved = asFloor;
            continue;
          }
        }

        g[y][x] = ch;
      }
    }
  }

  // 3. Clean up random unused pits '~'
  {
    const g = cloneGrid(current.grid);
    const { activePits } = traceUsedCells(current);
    for (let y = 1; y < g.length - 1; y++) {
      for (let x = 1; x < g[0].length - 1; x++) {
        if (g[y][x] !== '~') continue;
        if (activePits.has(`${x},${y}`)) continue;
        const curMoves = solved.optimalMoves ?? 0;

        g[y][x] = '.';
        const asFloor = solveLevel(
          { ...current, grid: gridToStrings(g) },
          { maxStates: 20_000, maxMoves: curMoves, skipDiagnostics: true },
        );
        if (asFloor.solvable && asFloor.optimalMoves === curMoves) {
          current = { ...current, grid: gridToStrings(g) };
          solved = asFloor;
          continue;
        }

        g[y][x] = '#';
        const asWall = solveLevel(
          { ...current, grid: gridToStrings(g) },
          { maxStates: 20_000, maxMoves: curMoves, skipDiagnostics: true },
        );
        if (asWall.solvable && asWall.optimalMoves === curMoves) {
          current = { ...current, grid: gridToStrings(g) };
          solved = asWall;
          continue;
        }

        g[y][x] = '~';
      }
    }
  }

  // 4. Sculpt unreachable floor pockets into solid walls '#'
  const st = parseLevel(current);
  const visited = new Set<number>();
  const q: Pos[] = st.players.map((p) => p.pos);
  for (const p of q) visited.add(p.y * st.width + p.x);

  const protectedIdx = new Set<number>();
  for (const t of st.turnstiles) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = t.pivot.x + dx;
        const ny = t.pivot.y + dy;
        if (nx >= 0 && nx < st.width && ny >= 0 && ny < st.height) {
          protectedIdx.add(ny * st.width + nx);
        }
      }
    }
  }

  let head = 0;
  while (head < q.length) {
    const cur = q[head++];
    for (const d of DIRECTIONS) {
      const nx = cur.x + DIR_DELTA[d].x;
      const ny = cur.y + DIR_DELTA[d].y;
      if (nx <= 0 || nx >= st.width - 1 || ny <= 0 || ny >= st.height - 1) continue;
      const idx = ny * st.width + nx;
      if (visited.has(idx)) continue;
      if (st.tiles[idx] === 'wall') continue;
      visited.add(idx);
      q.push({ x: nx, y: ny });
    }
  }

  const sculptedTiles: TileType[] = [...st.tiles];
  let changed = false;
  for (let y = 1; y < st.height - 1; y++) {
    for (let x = 1; x < st.width - 1; x++) {
      const idx = y * st.width + x;
      if (!visited.has(idx) && !protectedIdx.has(idx) && sculptedTiles[idx] === 'floor') {
        sculptedTiles[idx] = 'wall';
        changed = true;
      }
    }
  }

  if (changed) {
    const sculpted = serializeStateToLevel(
      { ...st, tiles: sculptedTiles },
      { id: current.id, world: current.world, name: current.name },
    );
    const check = solveLevel(sculpted, {
      maxStates,
      maxMoves: solved.optimalMoves ?? undefined,
      skipDiagnostics: true,
    });
    if (check.solvable && check.optimalMoves === solved.optimalMoves) {
      current = sculpted;
    }
  }

  return current;
}
