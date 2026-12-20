import { sortCells, sortDirections } from './parser.ts';
import {
  addPos,
  Block,
  DIR_DELTA,
  Direction,
  GameState,
  MoveEvent,
  Player,
  Pos,
  posEq,
  PostMoveHook,
  rotateDir,
  StepResult,
  TileType,
  Turnstile,
} from './types.ts';

export function inBounds(state: GameState, pos: Pos): boolean {
  return pos.x >= 0 && pos.x < state.width && pos.y >= 0 && pos.y < state.height;
}

export function tileAt(state: GameState, pos: Pos): TileType {
  if (!inBounds(state, pos)) return 'wall';
  return state.tiles[pos.y * state.width + pos.x];
}

export function isWalkableTile(tile: TileType): boolean {
  return tile === 'floor' || tile === 'filled_pit' || tile === 'exit';
}

export function getTurnstileArmPos(t: Turnstile, arm: Direction): Pos {
  return addPos(t.pivot, DIR_DELTA[arm]);
}

export function findBlockAt(state: GameState, pos: Pos): Block | undefined {
  return state.blocks.find((b) => b.cells.some((c) => posEq(c, pos)));
}

export function findActivePlayerAt(
  state: GameState,
  pos: Pos,
  excludePlayerIndex?: number,
): Player | undefined {
  return state.players.find(
    (p, idx) => idx !== excludePlayerIndex && !p.exited && posEq(p.pos, pos),
  );
}

export function findTurnstilePivotAt(state: GameState, pos: Pos): Turnstile | undefined {
  return state.turnstiles.find((t) => posEq(t.pivot, pos));
}

export interface ArmHit {
  readonly turnstile: Turnstile;
  readonly arm: Direction;
}

export function findTurnstileArmAt(state: GameState, pos: Pos): ArmHit | undefined {
  for (const t of state.turnstiles) {
    for (const arm of t.arms) {
      if (posEq(getTurnstileArmPos(t, arm), pos)) {
        return { turnstile: t, arm };
      }
    }
  }
  return undefined;
}

/**
 * Determine 90-degree rotation direction (+1 CW, -1 CCW, 0 parallel/invalid)
 * when pushing a turnstile arm `armDir` in movement direction `moveDir`.
 * Uses screen coordinates (+x East, +y South).
 */
export function getTurnstileRotation(armDir: Direction, moveDir: Direction): 1 | -1 | 0 {
  const a = DIR_DELTA[armDir];
  const m = DIR_DELTA[moveDir];
  const cross = a.x * m.y - a.y * m.x;
  if (cross > 0) return 1;
  if (cross < 0) return -1;
  return 0;
}

function isCellFreeForBlock(
  state: GameState,
  pos: Pos,
  movingBlockId: string,
): boolean {
  if (!inBounds(state, pos)) return false;
  const tile = tileAt(state, pos);
  if (tile === 'wall' || tile === 'exit') return false;

  for (const b of state.blocks) {
    if (b.id !== movingBlockId && b.cells.some((c) => posEq(c, pos))) {
      return false;
    }
  }

  if (findTurnstilePivotAt(state, pos)) return false;
  if (findTurnstileArmAt(state, pos)) return false;
  if (findActivePlayerAt(state, pos)) return false;

  return true;
}

function isCellClearForTurnstileSweep(
  state: GameState,
  pos: Pos,
  rotatingTurnstileId: string,
  vacatingPlayerPos: Pos,
): boolean {
  if (!inBounds(state, pos)) return false;
  const tile = tileAt(state, pos);
  // Turnstile arms can swing over pits, filled_pits, floor, and exits, but not walls.
  if (tile === 'wall') return false;

  if (findBlockAt(state, pos)) return false;

  for (const t of state.turnstiles) {
    if (t.id === rotatingTurnstileId) continue;
    if (posEq(t.pivot, pos)) return false;
    for (const arm of t.arms) {
      if (posEq(getTurnstileArmPos(t, arm), pos)) return false;
    }
  }

  // Other active players block rotation; the pushing player's own vacating cell
  // can be swept behind them in a revolving-door push.
  for (const p of state.players) {
    if (p.exited) continue;
    if (posEq(p.pos, pos) && !posEq(p.pos, vacatingPlayerPos)) {
      return false;
    }
  }

  return true;
}

function findNextActivePlayerIndex(players: readonly Player[], currentIndex: number): number {
  for (let offset = 1; offset <= players.length; offset++) {
    const idx = (currentIndex + offset) % players.length;
    if (!players[idx].exited) return idx;
  }
  return currentIndex;
}

/**
 * Switch control to the next active (non-exited) character, or a specific player index.
 * Switching characters does not increment the move counter.
 */
export function switchPlayer(state: GameState, targetIndex?: number): StepResult {
  if (state.status === 'won') {
    return { state, moved: false, events: [] };
  }

  const current = state.players[state.activePlayerIndex];
  const nextIndex =
    targetIndex !== undefined
      ? targetIndex
      : findNextActivePlayerIndex(state.players, state.activePlayerIndex);

  if (
    nextIndex < 0 ||
    nextIndex >= state.players.length ||
    nextIndex === state.activePlayerIndex ||
    state.players[nextIndex].exited
  ) {
    return { state, moved: false, events: [] };
  }

  const nextState: GameState = {
    ...state,
    activePlayerIndex: nextIndex,
  };

  return {
    state: nextState,
    moved: true,
    events: [
      {
        type: 'player_switch',
        fromPlayerId: current.id,
        toPlayerId: state.players[nextIndex].id,
      },
    ],
  };
}

/**
 * Default post-move hook resolving exits and win detection.
 */
export const exitAndWinHook: PostMoveHook = (state, events) => {
  const active = state.players[state.activePlayerIndex];
  if (!active || active.exited) return state;

  if (tileAt(state, active.pos) !== 'exit') {
    return state;
  }

  const updatedPlayers = state.players.map((p, idx) =>
    idx === state.activePlayerIndex ? { ...p, exited: true } : p,
  );

  events.push({
    type: 'player_exit',
    playerId: active.id,
    pos: active.pos,
  });

  const allExited = updatedPlayers.every((p) => p.exited);
  if (allExited) {
    events.push({ type: 'level_won' });
    return {
      ...state,
      players: updatedPlayers,
      status: 'won',
    };
  }

  const nextActiveIdx = findNextActivePlayerIndex(updatedPlayers, state.activePlayerIndex);
  return {
    ...state,
    players: updatedPlayers,
    activePlayerIndex: nextActiveIdx,
  };
};

const DEFAULT_HOOKS: readonly PostMoveHook[] = [exitAndWinHook];

/**
 * Execute one cardinal move for the active player. Pure & immutable.
 */
export function applyMove(
  state: GameState,
  dir: Direction,
  hooks: readonly PostMoveHook[] = DEFAULT_HOOKS,
): StepResult {
  if (state.status === 'won') {
    return { state, moved: false, events: [] };
  }

  const player = state.players[state.activePlayerIndex];
  if (!player || player.exited) {
    return { state, moved: false, events: [] };
  }

  const delta = DIR_DELTA[dir];
  const target = addPos(player.pos, delta);
  const events: MoveEvent[] = [];

  const bump = (reason: string): StepResult => {
    const facingState: GameState =
      player.facing === dir
        ? state
        : {
            ...state,
            players: state.players.map((p, i) =>
              i === state.activePlayerIndex ? { ...p, facing: dir } : p,
            ),
          };
    return {
      state: facingState,
      moved: false,
      events: [
        {
          type: 'player_bump',
          playerId: player.id,
          pos: player.pos,
          dir,
          reason,
        },
      ],
    };
  };

  if (!inBounds(state, target)) {
    return bump('bounds');
  }

  const targetTile = tileAt(state, target);
  if (targetTile === 'wall') {
    return bump('wall');
  }

  if (findTurnstilePivotAt(state, target)) {
    return bump('pivot');
  }

  if (findActivePlayerAt(state, target, state.activePlayerIndex)) {
    return bump('player');
  }

  // 1. Check for Turnstile Arm push
  const armHit = findTurnstileArmAt(state, target);
  if (armHit) {
    const { turnstile, arm } = armHit;
    const rot = getTurnstileRotation(arm, dir);
    if (rot === 0) {
      return bump('turnstile_parallel');
    }

    // Check every arm's swept diagonal corner and destination cardinal cell
    const rotatedArms: Direction[] = [];
    for (const a of turnstile.arms) {
      const nextArm = rotateDir(a, rot);
      rotatedArms.push(nextArm);

      const destCell = addPos(turnstile.pivot, DIR_DELTA[nextArm]);
      const cornerCell = addPos(
        addPos(turnstile.pivot, DIR_DELTA[a]),
        DIR_DELTA[nextArm],
      );

      if (
        !isCellClearForTurnstileSweep(state, cornerCell, turnstile.id, player.pos) ||
        !isCellClearForTurnstileSweep(state, destCell, turnstile.id, player.pos)
      ) {
        return bump('turnstile_blocked');
      }
    }

    // Can the player step onto `target`, or does a trailing arm swing into `target`
    // (revolving-door pass-through to `target + delta`)?
    const trailingArmLandsOnTarget = rotatedArms.includes(arm);
    let finalPlayerPos = target;
    let passThrough: Pos | undefined;

    if (!isWalkableTile(targetTile)) {
      return bump('pit');
    }

    if (trailingArmLandsOnTarget) {
      const passTarget = addPos(target, delta);
      const passTile = tileAt(state, passTarget);
      if (!isWalkableTile(passTile)) {
        return bump('turnstile_exit_blocked');
      }
      // Note: passTarget is the pushed arm's sweep corner, already confirmed clear of
      // walls/blocks/turnstiles/other players above.
      passThrough = target;
      finalPlayerPos = passTarget;
    }

    const nextArms = sortDirections(rotatedArms);
    const nextTurnstiles = state.turnstiles.map((t) =>
      t.id === turnstile.id ? { ...t, arms: nextArms } : t,
    );
    const nextPlayers = state.players.map((p, i) =>
      i === state.activePlayerIndex ? { ...p, pos: finalPlayerPos, facing: dir } : p,
    );

    events.push({
      type: 'turnstile_rotate',
      turnstileId: turnstile.id,
      pivot: turnstile.pivot,
      fromArms: turnstile.arms,
      toArms: nextArms,
      rotation: rot,
    });
    events.push({
      type: 'player_move',
      playerId: player.id,
      from: player.pos,
      to: finalPlayerPos,
      dir,
      ...(passThrough ? { passThrough } : {}),
    });

    let nextState: GameState = {
      ...state,
      turnstiles: nextTurnstiles,
      players: nextPlayers,
      moves: state.moves + 1,
    };

    for (const hook of hooks) {
      nextState = hook(nextState, events);
    }

    return { state: nextState, moved: true, events };
  }

  // 2. Check for Pushable Block
  const block = findBlockAt(state, target);
  if (block) {
    const newCells = sortCells(block.cells.map((c) => addPos(c, delta)));
    for (const nc of newCells) {
      if (!isCellFreeForBlock(state, nc, block.id)) {
        return bump('block_blocked');
      }
    }

    // Kwirk Overhang Rule: block falls into pits ONLY if ALL of its new cells are pits
    const fallsIntoPit = newCells.every((c) => tileAt(state, c) === 'pit');
    const nextTiles = fallsIntoPit ? [...state.tiles] : state.tiles;
    if (fallsIntoPit) {
      for (const c of newCells) {
        (nextTiles as TileType[])[c.y * state.width + c.x] = 'filled_pit';
      }
    }

    // Verify the tile the player is stepping onto is walkable after any pit-fill
    const steppedTile = nextTiles[target.y * state.width + target.x];
    if (!isWalkableTile(steppedTile)) {
      return bump('pit');
    }

    const nextBlocks = fallsIntoPit
      ? state.blocks.filter((b) => b.id !== block.id)
      : state.blocks.map((b) => (b.id === block.id ? { ...b, cells: newCells } : b));

    const nextPlayers = state.players.map((p, i) =>
      i === state.activePlayerIndex ? { ...p, pos: target, facing: dir } : p,
    );

    events.push({
      type: 'block_push',
      blockId: block.id,
      fromCells: block.cells,
      toCells: newCells,
      dir,
    });
    if (fallsIntoPit) {
      events.push({
        type: 'block_drop',
        blockId: block.id,
        cells: newCells,
      });
    }
    events.push({
      type: 'player_move',
      playerId: player.id,
      from: player.pos,
      to: target,
      dir,
    });

    let nextState: GameState = {
      ...state,
      tiles: nextTiles,
      blocks: nextBlocks,
      players: nextPlayers,
      moves: state.moves + 1,
    };

    for (const hook of hooks) {
      nextState = hook(nextState, events);
    }

    return { state: nextState, moved: true, events };
  }

  // 3. Normal floor / filled_pit / exit step
  if (!isWalkableTile(targetTile)) {
    return bump('pit');
  }

  const nextPlayers = state.players.map((p, i) =>
    i === state.activePlayerIndex ? { ...p, pos: target, facing: dir } : p,
  );

  events.push({
    type: 'player_move',
    playerId: player.id,
    from: player.pos,
    to: target,
    dir,
  });

  let nextState: GameState = {
    ...state,
    players: nextPlayers,
    moves: state.moves + 1,
  };

  for (const hook of hooks) {
    nextState = hook(nextState, events);
  }

  return { state: nextState, moved: true, events };
}
