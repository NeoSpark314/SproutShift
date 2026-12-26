import { parseLevel, sortDirections } from '../../src/engine/parser.ts';
import {
  DIR_DELTA,
  Direction,
  DIRECTIONS,
  LevelDef,
  Pos,
  rotateDir,
} from '../../src/engine/types.ts';
import {
  ARM_SHAPES,
  cloneGrid,
  gridToStrings,
  isFreeForEntity,
  isSensibleArrowSpot,
  ONEWAY_CHARS,
  PackConfig,
  Rng,
} from './config.ts';
import { findPinchCells } from './templates.ts';

export function mutateLevel(rng: Rng, base: LevelDef, pack: PackConfig): LevelDef | null {
  const g = cloneGrid(base.grid);
  const h = g.length;
  const w = g[0].length;
  const turnstiles: Array<{ x: number; y: number; arms: Direction[]; linkGroup?: number }> = (
    base.turnstiles ?? []
  ).map((t) => ({
    x: t.x,
    y: t.y,
    arms: [...t.arms],
    ...(t.linkGroup !== undefined ? { linkGroup: t.linkGroup } : {}),
  }));

  const op = rng.int(0, 8);

  if (op === 0 && turnstiles.length > 0) {
    const t = rng.pick(turnstiles);
    const nextArms = rng.chance(0.5)
      ? t.arms.map((a) => rotateDir(a, rng.chance(0.5) ? 1 : -1))
      : rng.pick(ARM_SHAPES);
    let ok = true;
    for (const a of nextArms) {
      const ax = t.x + DIR_DELTA[a].x;
      const ay = t.y + DIR_DELTA[a].y;
      if (ax <= 0 || ax >= w - 1 || ay <= 0 || ay >= h - 1) ok = false;
      else if (g[ay][ax] === '#' || g[ay][ax] === 'E' || g[ay][ax] === '1' || g[ay][ax] === '2') ok = false;
      else if (g[ay][ax] >= 'A' && g[ay][ax] <= 'Z') ok = false;
      else if (turnstiles.some((o) => o !== t && o.x === ax && o.y === ay)) ok = false;
    }
    if (!ok) return null;
    t.arms = sortDirections(nextArms);
  } else if (op === 1) {
    const x = rng.int(1, Math.floor(w / 2));
    const y = rng.int(1, h - 2);
    const mx = w - 1 - x;
    const toggle = (tx: number, ty: number, makeWall: boolean): void => {
      if (makeWall) {
        if (isFreeForEntity(g, tx, ty, turnstiles)) g[ty][tx] = '#';
      } else if (g[ty][tx] === '#') {
        g[ty][tx] = '.';
      }
    };
    const makeWall = g[y][x] === '.';
    toggle(x, y, makeWall);
    if (rng.chance(0.75) && mx !== x) {
      toggle(mx, y, makeWall);
    }
  } else if (op === 2 && (pack.id === 'oneway' || pack.id === 'master')) {
    const pinches = findPinchCells(g, turnstiles);
    if (pinches.length > 0 && rng.chance(0.6)) {
      const p = rng.pick(pinches);
      const ch = rng.pick(p.preferred);
      if (isSensibleArrowSpot(g, p.x, p.y, ch)) g[p.y][p.x] = ch;
    } else {
      const x = rng.int(1, w - 2);
      const y = rng.int(1, h - 2);
      const ch = g[y][x];
      if (ONEWAY_CHARS.includes(ch)) {
        const nextCh = rng.pick(ONEWAY_CHARS);
        g[y][x] = rng.chance(0.3) || !isSensibleArrowSpot(g, x, y, nextCh) ? '.' : nextCh;
      } else if (ch === '.') {
        const nextCh = rng.pick(ONEWAY_CHARS);
        if (isSensibleArrowSpot(g, x, y, nextCh)) g[y][x] = nextCh;
      }
    }
  } else if (op === 3) {
    const pid = pack.id === 'master' && rng.chance(0.5) ? '2' : '1';
    let px = -1;
    let py = -1;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        if (g[y][x] === pid) {
          px = x;
          py = y;
        }
      }
    }
    if (px < 0) return null;
    const dir = rng.pick(DIRECTIONS);
    const nx = px + DIR_DELTA[dir].x;
    const ny = py + DIR_DELTA[dir].y;
    if (nx >= 1 && nx < w - 1 && ny >= 1 && ny < h - 1 && isFreeForEntity(g, nx, ny, turnstiles)) {
      g[py][px] = '.';
      g[ny][nx] = pid;
    }
  } else if (op === 4) {
    const x = rng.int(1, w - 2);
    const y = rng.int(1, h - 2);
    if (g[y][x] === '~') g[y][x] = '.';
    else if (isFreeForEntity(g, x, y, turnstiles)) g[y][x] = '~';
  } else if (op === 5) {
    const blocksPresent = new Set<string>();
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        if (g[y][x] >= 'A' && g[y][x] <= 'Z' && g[y][x] !== 'E') {
          blocksPresent.add(g[y][x]);
        }
      }
    }
    if (blocksPresent.size > 0) {
      const targetId = rng.pick([...blocksPresent]);
      const cells: Pos[] = [];
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          if (g[y][x] === targetId) cells.push({ x, y });
        }
      }
      const d = DIR_DELTA[rng.pick(DIRECTIONS)];
      const nextCells = cells.map((c) => ({ x: c.x + d.x, y: c.y + d.y }));
      for (const c of cells) g[c.y][c.x] = '.';
      const canMove = nextCells.every(
        (nc) =>
          nc.x >= 1 &&
          nc.x < w - 1 &&
          nc.y >= 1 &&
          nc.y < h - 1 &&
          isFreeForEntity(g, nc.x, nc.y, turnstiles),
      );
      if (canMove) {
        for (const nc of nextCells) g[nc.y][nc.x] = targetId;
      } else {
        for (const c of cells) g[c.y][c.x] = targetId;
        return null;
      }
    }
  } else if (op === 6 && turnstiles.length > 0 && (pack.id === 'gears' || pack.id === 'master')) {
    const t = rng.pick(turnstiles);
    if (t.linkGroup === undefined) {
      t.linkGroup = turnstiles.length >= 4 && rng.chance(0.4) ? 2 : 1;
    } else if (turnstiles.filter((x) => x.linkGroup === t.linkGroup).length > 2) {
      delete t.linkGroup;
    }
  } else if (op === 7) {
    let ex = -1;
    let ey = -1;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        if (g[y][x] === 'E') {
          ex = x;
          ey = y;
        }
      }
    }
    if (ex < 0) return null;
    const ny = rng.int(1, h - 2);
    const nx = rng.chance(0.7) ? w - 2 : rng.int(w - 3, w - 2);
    if (isFreeForEntity(g, nx, ny, turnstiles)) {
      g[ey][ex] = '.';
      g[ny][nx] = 'E';
    }
  } else if (op === 8) {
    // Grow an existing block by 1 adjacent tile or add a new companion block + pit
    const blockCells = new Map<string, Pos[]>();
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const ch = g[y][x];
        if (ch >= 'A' && ch <= 'Z' && ch !== 'E') {
          const list = blockCells.get(ch) ?? [];
          list.push({ x, y });
          blockCells.set(ch, list);
        }
      }
    }
    if (blockCells.size > 0 && rng.chance(0.5)) {
      const targetId = rng.pick([...blockCells.keys()]);
      const cells = blockCells.get(targetId)!;
      if (cells.length < 4) {
        const anchor = rng.pick(cells);
        const d = DIR_DELTA[rng.pick(DIRECTIONS)];
        const nx = anchor.x + d.x;
        const ny = anchor.y + d.y;
        if (nx >= 1 && nx < w - 1 && ny >= 1 && ny < h - 1 && isFreeForEntity(g, nx, ny, turnstiles)) {
          g[ny][nx] = targetId;
        }
      }
    } else if (blockCells.size < 3) {
      const nextLetter = ['A', 'B', 'C'].find((ch) => !blockCells.has(ch));
      if (nextLetter) {
        const bx = rng.int(1, w - 2);
        const by = rng.int(1, h - 2);
        const px = rng.int(1, w - 2);
        const py = rng.int(1, h - 2);
        if (
          (bx !== px || by !== py) &&
          isFreeForEntity(g, bx, by, turnstiles) &&
          isFreeForEntity(g, px, py, turnstiles)
        ) {
          g[by][bx] = nextLetter;
          g[py][px] = '~';
        }
      }
    }
  }

  const next: LevelDef = {
    ...base,
    grid: gridToStrings(g),
    ...(turnstiles.length > 0 ? { turnstiles } : {}),
  };

  try {
    parseLevel(next);
    return next;
  } catch {
    return null;
  }
}
