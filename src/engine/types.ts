export type Direction = 'N' | 'E' | 'S' | 'W';

export const DIRECTIONS: readonly Direction[] = ['N', 'E', 'S', 'W'] as const;

export interface Pos {
  readonly x: number;
  readonly y: number;
}

export const DIR_DELTA: Readonly<Record<Direction, Pos>> = {
  N: { x: 0, y: -1 },
  E: { x: 1, y: 0 },
  S: { x: 0, y: 1 },
  W: { x: -1, y: 0 },
};

export function rotateDir(dir: Direction, steps: 1 | -1): Direction {
  const idx = DIRECTIONS.indexOf(dir);
  return DIRECTIONS[(idx + steps + 4) % 4];
}

export function oppositeDir(dir: Direction): Direction {
  const idx = DIRECTIONS.indexOf(dir);
  return DIRECTIONS[(idx + 2) % 4];
}

export function addPos(a: Pos, b: Pos): Pos {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function posEq(a: Pos, b: Pos): boolean {
  return a.x === b.x && a.y === b.y;
}

/**
 * Extensible tile types.
 */
export type TileType =
  | 'floor'
  | 'wall'
  | 'pit'
  | 'filled_pit'
  | 'exit'
  | 'oneway_N'
  | 'oneway_E'
  | 'oneway_S'
  | 'oneway_W';

export function getOneWayDir(tile: TileType): Direction | null {
  switch (tile) {
    case 'oneway_N':
      return 'N';
    case 'oneway_E':
      return 'E';
    case 'oneway_S':
      return 'S';
    case 'oneway_W':
      return 'W';
    default:
      return null;
  }
}

export function oneWayTileForDir(dir: Direction): TileType {
  switch (dir) {
    case 'N':
      return 'oneway_N';
    case 'E':
      return 'oneway_E';
    case 'S':
      return 'oneway_S';
    case 'W':
      return 'oneway_W';
  }
}

/**
 * Extensible block kinds for future block mechanics (e.g., 'heavy', 'ice').
 */
export type BlockKind = 'standard';

export interface Block {
  readonly id: string;
  readonly kind: BlockKind;
  readonly cells: readonly Pos[];
  readonly colorIndex: number;
}

export interface TurnstileDef {
  readonly x: number;
  readonly y: number;
  readonly arms: readonly Direction[];
  /** Optional link group (1, 2, ...). Linked turnstiles rotate in unison. */
  readonly linkGroup?: number;
}

export interface Turnstile {
  readonly id: string;
  readonly pivot: Pos;
  readonly arms: readonly Direction[];
  readonly linkGroup?: number;
}

export interface Player {
  readonly id: number;
  readonly pos: Pos;
  readonly facing: Direction;
  readonly exited: boolean;
}

export interface LevelDef {
  readonly id: string;
  readonly world: number;
  readonly name: string;
  readonly subtitle?: string;
  readonly par?: number;
  readonly difficulty?: number;
  readonly grid: readonly string[];
  readonly turnstiles?: readonly TurnstileDef[];
  readonly meta?: Readonly<Record<string, unknown>>;
}

export type GameStatus = 'playing' | 'won';

export interface GameState {
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly TileType[];
  readonly blocks: readonly Block[];
  readonly turnstiles: readonly Turnstile[];
  readonly players: readonly Player[];
  readonly activePlayerIndex: number;
  readonly moves: number;
  readonly status: GameStatus;
}

export type MoveEvent =
  | {
      readonly type: 'player_move';
      readonly playerId: number;
      readonly from: Pos;
      readonly to: Pos;
      readonly dir: Direction;
      readonly passThrough?: Pos;
      readonly glidedTiles?: readonly Pos[];
    }
  | {
      readonly type: 'player_bump';
      readonly playerId: number;
      readonly pos: Pos;
      readonly dir: Direction;
      readonly reason: string;
    }
  | {
      readonly type: 'player_exit';
      readonly playerId: number;
      readonly pos: Pos;
    }
  | {
      readonly type: 'block_push';
      readonly blockId: string;
      readonly fromCells: readonly Pos[];
      readonly toCells: readonly Pos[];
      readonly dir: Direction;
      readonly glidedTiles?: readonly Pos[];
    }
  | {
      readonly type: 'block_drop';
      readonly blockId: string;
      readonly cells: readonly Pos[];
    }
  | {
      readonly type: 'turnstile_rotate';
      readonly turnstileId: string;
      readonly pivot: Pos;
      readonly fromArms: readonly Direction[];
      readonly toArms: readonly Direction[];
      readonly rotation: 1 | -1;
    }
  | {
      readonly type: 'player_switch';
      readonly fromPlayerId: number;
      readonly toPlayerId: number;
    }
  | {
      readonly type: 'level_won';
    };

export interface StepResult {
  readonly state: GameState;
  readonly moved: boolean;
  readonly events: readonly MoveEvent[];
}

/**
 * Extensibility hook for future tile/mechanic plugins (e.g., ice slides,
 * pressure plates, teleporters) executed after a core move resolves.
 */
export type PostMoveHook = (state: GameState, events: MoveEvent[]) => GameState;
