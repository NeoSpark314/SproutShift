import { sortCells, sortDirections } from './parser.ts';
import {
  addPos,
  Block,
  DIR_DELTA,
  Direction,
  GameState,
  getOneWayDir,
  MoveEvent,
  oppositeDir,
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
  return (
    tile === 'floor' ||
    tile === 'filled_pit' ||
    tile === 'exit' ||
    getOneWayDir(tile) !== null
  );
}

export function canEnterTile(tile: TileType, moveDir: Direction): boolean {
  const arrow = getOneWayDir(tile);
  return arrow === null || arrow === moveDir;
}

export function canLeaveTile(tile: TileType, moveDir: Direction): boolean {
  const arrow = getOneWayDir(tile);
  return arrow === null || oppositeDir(arrow) !== moveDir;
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
  rotatingIds: ReadonlySet<string>,
  vacatingPlayerPos: Pos | null,
  playerNextPos: Pos | null,
): boolean {
  if (!inBounds(state, pos)) return false;
  const tile = tileAt(state, pos);
  // Turnstile arms can swing over floor, pits, filled_pits, one-way tiles, and exits, but not walls.
  if (tile === 'wall') return false;

  if (findBlockAt(state, pos)) return false;

  for (const t of state.turnstiles) {
    if (posEq(t.pivot, pos)) return false;
    if (rotatingIds.has(t.id)) continue;
    for (const arm of t.arms) {
      if (posEq(getTurnstileArmPos(t, arm), pos)) return false;
    }
  }

  for (const p of state.players) {
    if (p.exited) continue;
    if (posEq(p.pos, pos)) {
      if (!vacatingPlayerPos || !posEq(p.pos, vacatingPlayerPos)) {
        return false;
      }
    }
  }

  if (playerNextPos && posEq(playerNextPos, pos)) {
    return false;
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
const EMPTY_EVENTS: readonly MoveEvent[] = [];

function resolveExitAndWinFast(state: GameState): GameState {
  const active = state.players[state.activePlayerIndex];
  if (!active || active.exited) return state;
  if (tileAt(state, active.pos) !== 'exit') return state;

  const updatedPlayers = state.players.map((p, idx) =>
    idx === state.activePlayerIndex ? { ...p, exited: true } : p,
  );
  if (updatedPlayers.every((p) => p.exited)) {
    return { ...state, players: updatedPlayers, status: 'won' };
  }
  return {
    ...state,
    players: updatedPlayers,
    activePlayerIndex: findNextActivePlayerIndex(updatedPlayers, state.activePlayerIndex),
  };
}

function resolvePlayerAutoGlide(
  state: GameState,
  startPos: Pos,
  initialDir: Direction,
  movingPlayerIndex: number,
): { finalPos: Pos; glidedTiles: Pos[] } | null {
  let cursor = startPos;
  let curDir = initialDir;
  const glidedTiles: Pos[] = [];

  for (let steps = 0; steps < 16; steps++) {
    const arrow = getOneWayDir(tileAt(state, cursor));
    if (arrow === null) {
      return { finalPos: cursor, glidedTiles };
    }
    if (arrow !== curDir) {
      return null;
    }
    glidedTiles.push(cursor);
    const nextPos = addPos(cursor, DIR_DELTA[arrow]);
    if (!inBounds(state, nextPos)) return null;
    const nextTile = tileAt(state, nextPos);
    if (!isWalkableTile(nextTile) || !canEnterTile(nextTile, arrow)) return null;
    if (findTurnstilePivotAt(state, nextPos)) return null;
    if (findTurnstileArmAt(state, nextPos)) return null;
    if (findBlockAt(state, nextPos)) return null;
    if (findActivePlayerAt(state, nextPos, movingPlayerIndex)) return null;
    // Prevent gliding back onto the moving player's own origin
    if (posEq(nextPos, state.players[movingPlayerIndex].pos)) return null;

    cursor = nextPos;
    curDir = arrow;
  }

  return null;
}

/**
 * Execute one cardinal move for the active player. Pure & immutable.
 */
export function applyMove(
  state: GameState,
  dir: Direction,
  hooks: readonly PostMoveHook[] = DEFAULT_HOOKS,
  collectEvents = true,
): StepResult {
  if (state.status === 'won') {
    return { state, moved: false, events: EMPTY_EVENTS };
  }

  const player = state.players[state.activePlayerIndex];
  if (!player || player.exited) {
    return { state, moved: false, events: EMPTY_EVENTS };
  }

  const delta = DIR_DELTA[dir];
  const target = addPos(player.pos, delta);
  const events: MoveEvent[] = collectEvents ? [] : (EMPTY_EVENTS as MoveEvent[]);

  const bump = (reason: string): StepResult => {
    if (!collectEvents) {
      return { state, moved: false, events: EMPTY_EVENTS };
    }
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

  const currentTile = tileAt(state, player.pos);
  if (!canLeaveTile(currentTile, dir)) {
    return bump('oneway');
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

  // 1. Check for Turnstile Arm push (supports linked/geared turnstile groups!)
  const armHit = findTurnstileArmAt(state, target);
  if (armHit) {
    const { turnstile, arm } = armHit;
    const rot = getTurnstileRotation(arm, dir);
    if (rot === 0) {
      return bump('turnstile_parallel');
    }

    if (!isWalkableTile(targetTile) || !canEnterTile(targetTile, dir)) {
      return bump('oneway_or_pit');
    }

    const rotatingGroup =
      turnstile.linkGroup !== undefined
        ? state.turnstiles.filter((t) => t.linkGroup === turnstile.linkGroup)
        : [turnstile];
    const rotatingIds = new Set(rotatingGroup.map((t) => t.id));

    const pushedRotatedArms = turnstile.arms.map((a) => rotateDir(a, rot));
    const trailingArmLandsOnTarget = pushedRotatedArms.includes(arm);
    let finalPlayerPos = target;
    let passThrough: Pos | undefined;

    if (trailingArmLandsOnTarget) {
      if (!canLeaveTile(targetTile, dir)) {
        return bump('oneway');
      }
      const passTarget = addPos(target, delta);
      const passTile = tileAt(state, passTarget);
      if (!isWalkableTile(passTile) || !canEnterTile(passTile, dir)) {
        return bump('turnstile_exit_blocked');
      }
      passThrough = target;
      finalPlayerPos = passTarget;
    }

    // Validate every turnstile in the linked group
    const rotatedArmsById = new Map<string, Direction[]>();
    const claimedDestCells = new Set<string>();

    for (const ts of rotatingGroup) {
      const isPushed = ts.id === turnstile.id;
      const nextArms: Direction[] = [];
      for (const a of ts.arms) {
        const nextArm = rotateDir(a, rot);
        nextArms.push(nextArm);

        const destCell = addPos(ts.pivot, DIR_DELTA[nextArm]);
        const cornerCell = addPos(addPos(ts.pivot, DIR_DELTA[a]), DIR_DELTA[nextArm]);

        const destKey = `${destCell.x},${destCell.y}`;
        if (claimedDestCells.has(destKey)) {
          return bump('turnstile_blocked');
        }
        claimedDestCells.add(destKey);

        // The pushed turnstile's own trailing/leading arms coordinate with the moving player;
        // any remotely linked turnstile must not hit the player's current or final tile.
        const vacatingPos = isPushed ? player.pos : null;
        const playerFinalCheck = isPushed ? null : finalPlayerPos;

        if (
          !isCellClearForTurnstileSweep(state, cornerCell, rotatingIds, vacatingPos, playerFinalCheck) ||
          !isCellClearForTurnstileSweep(state, destCell, rotatingIds, vacatingPos, playerFinalCheck)
        ) {
          return bump('turnstile_blocked');
        }
      }
      rotatedArmsById.set(ts.id, sortDirections(nextArms));
    }

    const nextTurnstiles = state.turnstiles.map((t) => {
      const nextArms = rotatedArmsById.get(t.id);
      return nextArms ? { ...t, arms: nextArms } : t;
    });

    // If the player landed on a one-way valve after rotating the turnstile, auto-glide past it!
    let glidedTiles: Pos[] = [];
    if (getOneWayDir(tileAt(state, finalPlayerPos)) !== null) {
      const postRotateState: GameState = { ...state, turnstiles: nextTurnstiles };
      const glide = resolvePlayerAutoGlide(
        postRotateState,
        finalPlayerPos,
        dir,
        state.activePlayerIndex,
      );
      if (!glide) {
        return bump('oneway_blocked');
      }
      finalPlayerPos = glide.finalPos;
      glidedTiles = glide.glidedTiles;
    }

    const nextPlayers = state.players.map((p, i) =>
      i === state.activePlayerIndex ? { ...p, pos: finalPlayerPos, facing: dir } : p,
    );

    if (collectEvents) {
      for (const ts of rotatingGroup) {
        events.push({
          type: 'turnstile_rotate',
          turnstileId: ts.id,
          pivot: ts.pivot,
          fromArms: ts.arms,
          toArms: rotatedArmsById.get(ts.id)!,
          rotation: rot,
        });
      }
      events.push({
        type: 'player_move',
        playerId: player.id,
        from: player.pos,
        to: finalPlayerPos,
        dir,
        ...(passThrough ? { passThrough } : {}),
        ...(glidedTiles.length > 0 ? { glidedTiles } : {}),
      });
    }

    let nextState: GameState = {
      ...state,
      turnstiles: nextTurnstiles,
      players: nextPlayers,
      moves: state.moves + 1,
    };

    if (!collectEvents && hooks === DEFAULT_HOOKS) {
      nextState = resolveExitAndWinFast(nextState);
    } else {
      for (const hook of hooks) {
        nextState = hook(nextState, events);
      }
    }

    return { state: nextState, moved: true, events };
  }

  // 2. Check for Pushable Block
  const block = findBlockAt(state, target);
  if (block) {
    // Player must be allowed to enter target tile (respecting one-way arrows)
    if (!canEnterTile(targetTile, dir)) {
      return bump('oneway');
    }

    // Block cells must obey one-way exit/enter constraints and destination clearance
    for (const c of block.cells) {
      if (!canLeaveTile(tileAt(state, c), dir)) {
        return bump('block_oneway');
      }
    }

    let newCells = sortCells(block.cells.map((c) => addPos(c, delta)));
    for (const nc of newCells) {
      if (!isCellFreeForBlock(state, nc, block.id)) {
        return bump('block_blocked');
      }
      if (!canEnterTile(tileAt(state, nc), dir)) {
        return bump('block_oneway');
      }
    }

    // Auto-glide block past any one-way arrow tiles it enters along `dir`
    const blockGlidedTiles: Pos[] = [];
    for (let gStep = 0; gStep < 16; gStep++) {
      const arrowCells = newCells.filter((c) => getOneWayDir(tileAt(state, c)) !== null);
      if (arrowCells.length === 0) break;
      if (arrowCells.some((c) => getOneWayDir(tileAt(state, c)) !== dir)) {
        return bump('block_oneway');
      }
      for (const ac of arrowCells) {
        if (!blockGlidedTiles.some((p) => posEq(p, ac))) {
          blockGlidedTiles.push(ac);
        }
      }
      const glidedNext = sortCells(newCells.map((c) => addPos(c, delta)));
      for (const nc of glidedNext) {
        if (!isCellFreeForBlock(state, nc, block.id)) {
          return bump('block_blocked');
        }
        if (!canEnterTile(tileAt(state, nc), dir)) {
          return bump('block_oneway');
        }
      }
      newCells = glidedNext;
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

    let finalPlayerPos = target;
    let playerGlidedTiles: Pos[] = [];
    if (getOneWayDir(steppedTile) !== null) {
      const postBlockState: GameState = { ...state, tiles: nextTiles, blocks: nextBlocks };
      const glide = resolvePlayerAutoGlide(
        postBlockState,
        target,
        dir,
        state.activePlayerIndex,
      );
      if (!glide) {
        return bump('oneway_blocked');
      }
      finalPlayerPos = glide.finalPos;
      playerGlidedTiles = glide.glidedTiles;
    }

    const nextPlayers = state.players.map((p, i) =>
      i === state.activePlayerIndex ? { ...p, pos: finalPlayerPos, facing: dir } : p,
    );

    if (collectEvents) {
      events.push({
        type: 'block_push',
        blockId: block.id,
        fromCells: block.cells,
        toCells: newCells,
        dir,
        ...(blockGlidedTiles.length > 0 ? { glidedTiles: blockGlidedTiles } : {}),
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
        to: finalPlayerPos,
        dir,
        ...(playerGlidedTiles.length > 0 ? { glidedTiles: playerGlidedTiles } : {}),
      });
    }

    let nextState: GameState = {
      ...state,
      tiles: nextTiles,
      blocks: nextBlocks,
      players: nextPlayers,
      moves: state.moves + 1,
    };

    if (!collectEvents && hooks === DEFAULT_HOOKS) {
      nextState = resolveExitAndWinFast(nextState);
    } else {
      for (const hook of hooks) {
        nextState = hook(nextState, events);
      }
    }

    return { state: nextState, moved: true, events };
  }

  // 3. Normal walkable step (floor / filled_pit / auto-glide one-way / exit)
  if (!isWalkableTile(targetTile)) {
    return bump('pit');
  }
  if (!canEnterTile(targetTile, dir)) {
    return bump('oneway');
  }

  let finalPos = target;
  let glidedTiles: Pos[] = [];
  if (getOneWayDir(targetTile) !== null) {
    const glide = resolvePlayerAutoGlide(state, target, dir, state.activePlayerIndex);
    if (!glide) {
      return bump('oneway_blocked');
    }
    finalPos = glide.finalPos;
    glidedTiles = glide.glidedTiles;
  }

  const nextPlayers = state.players.map((p, i) =>
    i === state.activePlayerIndex ? { ...p, pos: finalPos, facing: dir } : p,
  );

  if (collectEvents) {
    events.push({
      type: 'player_move',
      playerId: player.id,
      from: player.pos,
      to: finalPos,
      dir,
      ...(glidedTiles.length > 0 ? { passThrough: target, glidedTiles } : {}),
    });
  }

  let nextState: GameState = {
    ...state,
    players: nextPlayers,
    moves: state.moves + 1,
  };

  if (!collectEvents && hooks === DEFAULT_HOOKS) {
    nextState = resolveExitAndWinFast(nextState);
  } else {
    for (const hook of hooks) {
      nextState = hook(nextState, events);
    }
  }

  return { state: nextState, moved: true, events };
}
