import {
  Block,
  DIRECTIONS,
  Direction,
  GameState,
  LevelDef,
  Player,
  Pos,
  TileType,
  Turnstile,
  TurnstileDef,
} from './types.ts';

export function sortDirections(arms: readonly Direction[]): Direction[] {
  const unique = new Set<Direction>(arms);
  return DIRECTIONS.filter((d) => unique.has(d));
}

export function sortCells(cells: readonly Pos[]): Pos[] {
  return [...cells].sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));
}

function computeBlockColorIndex(id: string, cells: readonly Pos[]): number {
  if (cells.length === 1) return 0; // 1x1 terracotta
  const xs = cells.map((c) => c.x);
  const ys = cells.map((c) => c.y);
  const w = Math.max(...xs) - Math.min(...xs) + 1;
  const h = Math.max(...ys) - Math.min(...ys) + 1;
  if (w === 2 && h === 2 && cells.length === 4) return 2; // 2x2 jade/emerald
  if (w >= 2 || h >= 2) return 1; // 2x1 / 3x1 ochre/amber
  return id.charCodeAt(0) % 4;
}

/**
 * Parse a LevelDef (ASCII grid + turnstile metadata) into an immutable GameState.
 *
 * Grid legend:
 *  '#' = wall
 *  '.' or ' ' = floor
 *  '~' = pit / water
 *  '=' = pre-filled pit (bridge)
 *  'E' = exit stairs
 *  '^', '>', 'v', '<' = one-way floor arrows (N, E, S, W)
 *  '1'..'9' = playable characters
 *  'A'..'Z' (except 'E') = pushable blocks (cells sharing a letter form one rigid block)
 *  '*' = turnstile pivot (arms defined in level.turnstiles)
 */
export function parseLevel(level: LevelDef): GameState {
  if (!level.grid.length) {
    throw new Error(`Level "${level.id}" has an empty grid.`);
  }

  const height = level.grid.length;
  const width = Math.max(...level.grid.map((row) => row.length));
  if (width === 0) {
    throw new Error(`Level "${level.id}" has zero width.`);
  }

  const tiles: TileType[] = new Array<TileType>(width * height).fill('floor');
  const blockCellsMap = new Map<string, Pos[]>();
  const players: Player[] = [];
  const pivotMarkers = new Set<string>();

  for (let y = 0; y < height; y++) {
    const row = level.grid[y];
    for (let x = 0; x < width; x++) {
      const ch = x < row.length ? row[x] : '#';
      const idx = y * width + x;

      if (ch === '#') {
        tiles[idx] = 'wall';
      } else if (ch === '.' || ch === ' ') {
        tiles[idx] = 'floor';
      } else if (ch === '~') {
        tiles[idx] = 'pit';
      } else if (ch === '=') {
        tiles[idx] = 'filled_pit';
      } else if (ch === 'E') {
        tiles[idx] = 'exit';
      } else if (ch === '^') {
        tiles[idx] = 'oneway_N';
      } else if (ch === '>') {
        tiles[idx] = 'oneway_E';
      } else if (ch === 'v') {
        tiles[idx] = 'oneway_S';
      } else if (ch === '<') {
        tiles[idx] = 'oneway_W';
      } else if (ch === '*') {
        tiles[idx] = 'floor';
        pivotMarkers.add(`${x},${y}`);
      } else if (ch >= '1' && ch <= '9') {
        tiles[idx] = 'floor';
        players.push({
          id: Number(ch),
          pos: { x, y },
          facing: 'S',
          exited: false,
        });
      } else if (ch >= 'A' && ch <= 'Z') {
        tiles[idx] = 'floor';
        const list = blockCellsMap.get(ch) ?? [];
        list.push({ x, y });
        blockCellsMap.set(ch, list);
      } else {
        throw new Error(`Unknown grid character "${ch}" at (${x},${y}) in level "${level.id}".`);
      }
    }
  }

  players.sort((a, b) => a.id - b.id);
  if (players.length === 0) {
    throw new Error(`Level "${level.id}" has no player ('1'..'9').`);
  }

  const blocks: Block[] = [...blockCellsMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, rawCells]) => {
      const cells = sortCells(rawCells);
      return {
        id,
        kind: 'standard',
        cells,
        colorIndex: computeBlockColorIndex(id, cells),
      };
    });

  const turnstiles: Turnstile[] = (level.turnstiles ?? []).map((def, i) => {
    if (def.x < 0 || def.x >= width || def.y < 0 || def.y >= height) {
      throw new Error(`Turnstile ${i} out of bounds at (${def.x},${def.y}) in level "${level.id}".`);
    }
    return {
      id: `T${i + 1}`,
      pivot: { x: def.x, y: def.y },
      arms: sortDirections(def.arms),
      ...(def.linkGroup !== undefined ? { linkGroup: def.linkGroup } : {}),
    };
  });

  // Ensure any '*' marker without explicit turnstile entry doesn't silently break things
  for (const key of pivotMarkers) {
    const [xs, ys] = key.split(',');
    const x = Number(xs);
    const y = Number(ys);
    const exists = turnstiles.some((t) => t.pivot.x === x && t.pivot.y === y);
    if (!exists) {
      throw new Error(
        `Pivot marker '*' at (${x},${y}) in level "${level.id}" is missing from turnstiles metadata.`,
      );
    }
  }

  return {
    width,
    height,
    tiles,
    blocks,
    turnstiles,
    players,
    activePlayerIndex: 0,
    moves: 0,
    status: 'playing',
  };
}

/**
 * Serialize a GameState back into a clean LevelDef (for the level editor & export).
 */
export function serializeStateToLevel(
  state: GameState,
  meta: Pick<LevelDef, 'id' | 'world' | 'name'> &
    Partial<Pick<LevelDef, 'subtitle' | 'par' | 'difficulty'>>,
): LevelDef {
  const chars: string[][] = [];
  for (let y = 0; y < state.height; y++) {
    const row: string[] = [];
    for (let x = 0; x < state.width; x++) {
      const tile = state.tiles[y * state.width + x];
      switch (tile) {
        case 'wall':
          row.push('#');
          break;
        case 'pit':
          row.push('~');
          break;
        case 'filled_pit':
          row.push('=');
          break;
        case 'exit':
          row.push('E');
          break;
        case 'oneway_N':
          row.push('^');
          break;
        case 'oneway_E':
          row.push('>');
          break;
        case 'oneway_S':
          row.push('v');
          break;
        case 'oneway_W':
          row.push('<');
          break;
        default:
          row.push('.');
      }
    }
    chars.push(row);
  }

  for (const block of state.blocks) {
    for (const c of block.cells) {
      if (c.y >= 0 && c.y < state.height && c.x >= 0 && c.x < state.width) {
        chars[c.y][c.x] = block.id;
      }
    }
  }

  const turnstiles: TurnstileDef[] = state.turnstiles.map((t) => {
    if (t.pivot.y >= 0 && t.pivot.y < state.height && t.pivot.x >= 0 && t.pivot.x < state.width) {
      chars[t.pivot.y][t.pivot.x] = '*';
    }
    return {
      x: t.pivot.x,
      y: t.pivot.y,
      arms: sortDirections(t.arms),
      ...(t.linkGroup !== undefined ? { linkGroup: t.linkGroup } : {}),
    };
  });

  for (const p of state.players) {
    if (!p.exited && p.pos.y >= 0 && p.pos.y < state.height && p.pos.x >= 0 && p.pos.x < state.width) {
      chars[p.pos.y][p.pos.x] = String(p.id);
    }
  }

  const result: LevelDef = {
    id: meta.id,
    world: meta.world,
    name: meta.name,
    ...(meta.subtitle ? { subtitle: meta.subtitle } : {}),
    ...(meta.par !== undefined ? { par: meta.par } : {}),
    ...(meta.difficulty !== undefined ? { difficulty: meta.difficulty } : {}),
    grid: chars.map((r) => r.join('')),
    ...(turnstiles.length > 0 ? { turnstiles } : {}),
  };

  return result;
}
