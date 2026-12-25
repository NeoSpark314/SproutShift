import { parseLevel, sortDirections } from '../../src/engine/parser.ts';
import { DIR_DELTA, Direction, LevelDef, TurnstileDef } from '../../src/engine/types.ts';
import {
  ARM_SHAPES,
  gridToStrings,
  isFreeForEntity,
  isSensibleArrowSpot,
  ONEWAY_CHARS,
  PackConfig,
  Rng,
  SizeTier,
} from './config.ts';

/**
 * Architectural room skeletons across compact, tall portrait-friendly (9x8..11x9),
 * and wide multi-chamber (11x7..13x7) layouts.
 */
export function makeRoomSkeleton(
  rng: Rng,
  w: number,
  h: number,
  tier: SizeTier,
  pack: PackConfig,
): string[][] {
  const g: string[][] = [];
  for (let y = 0; y < h; y++) {
    const row: string[] = [];
    for (let x = 0; x < w; x++) {
      row.push(x === 0 || y === 0 || x === w - 1 || y === h - 1 ? '#' : '.');
    }
    g.push(row);
  }

  // 1. Tall / Square Portrait-Friendly Architectural Templates (9x8, 10x8, 10x9, 11x9)
  if (tier === 'tall') {
    const macro = rng.int(0, 2);
    if (macro === 0) {
      const r1 = Math.floor(h / 3);
      const r2 = h - 1 - r1;
      for (let x = 1; x < w - 1; x++) {
        g[r1][x] = '#';
        g[r2][x] = '#';
      }
      if (pack.id === 'gears' || (pack.id === 'master' && rng.chance(0.5))) {
        const midX = Math.floor(w / 2);
        for (let dx = -1; dx <= 1; dx++) {
          g[r1][midX + dx] = '.';
          g[r2][midX + dx] = '.';
        }
      } else {
        g[r1][1] = '.';
        g[r1][w - 2] = '.';
        g[r2][1] = '.';
        g[r2][w - 2] = '.';
      }
      return g;
    } else if (macro === 1) {
      const rx1 = 2;
      const rx2 = w - 3;
      const ry1 = 2;
      const ry2 = h - 3;
      for (let x = rx1; x <= rx2; x++) {
        g[ry1][x] = '#';
        g[ry2][x] = '#';
      }
      for (let y = ry1; y <= ry2; y++) {
        g[y][rx1] = '#';
        g[y][rx2] = '#';
      }
      const midX = Math.floor(w / 2);
      const midY = Math.floor(h / 2);
      g[ry1][midX] = '.';
      g[ry2][midX] = '.';
      g[midY][rx1] = '.';
      g[midY][rx2] = '.';
      return g;
    } else {
      const midX = Math.floor(w / 2);
      const midY = Math.floor(h / 2);
      for (let y = 1; y < h - 1; y++) g[y][midX] = '#';
      for (let x = 1; x < w - 1; x++) g[midY][x] = '#';
      g[1][midX] = '.';
      g[h - 2][midX] = '.';
      g[midY][1] = '.';
      g[midY][w - 2] = '.';
      return g;
    }
  }

  // 2. Wide Multi-Chamber Templates (11x7, 12x7, 13x7)
  if (tier === 'wide') {
    const macro = rng.int(0, 2);
    if (macro === 0) {
      const d1 = Math.floor(w / 3);
      const d2 = w - 1 - d1;
      for (let y = 1; y < h - 1; y++) {
        g[y][d1] = '#';
        g[y][d2] = '#';
      }
      if (pack.id === 'gears') {
        const midY = Math.floor(h / 2);
        for (let dy = -1; dy <= 1; dy++) {
          g[midY + dy][d1] = '.';
          g[midY + dy][d2] = '.';
        }
      } else {
        g[1][d1] = '.';
        g[h - 2][d1] = '.';
        g[1][d2] = '.';
        g[h - 2][d2] = '.';
      }
      return g;
    } else if (macro === 1) {
      const midX = Math.floor(w / 2);
      const midY = Math.floor(h / 2);
      for (let y = 1; y < h - 1; y++) g[y][midX] = '#';
      for (let x = 1; x < w - 1; x++) g[midY][x] = '#';
      g[1][midX] = '.';
      g[h - 2][midX] = '.';
      g[midY][2] = '.';
      g[midY][w - 3] = '.';
      return g;
    } else {
      const midX = Math.floor(w / 2);
      for (let y = 2; y < h - 2; y++) g[y][midX] = '#';
      g[2][2] = '#';
      g[2][w - 3] = '#';
      g[h - 3][2] = '#';
      g[h - 3][w - 3] = '#';
      return g;
    }
  }

  // 3. Compact Templates (9x5, 10x5, 9x6, 10x6)
  if (pack.id === 'oneway') {
    const template = rng.int(0, 2);
    if (template === 0) {
      const midX = Math.floor(w / 2);
      for (let y = 1; y < h - 1; y++) g[y][midX] = '#';
      g[1][midX] = '.';
      g[h - 2][midX] = '.';
    } else if (template === 1 && h >= 6) {
      const midY = Math.floor(h / 2);
      for (let x = 1; x < w - 1; x++) g[midY][x] = '#';
      const gx = rng.int(1, 2);
      g[midY][gx] = '.';
      g[midY][w - 1 - gx] = '.';
    } else {
      const cx = Math.floor(w / 2);
      const cy = Math.floor(h / 2);
      g[cy][cx] = '#';
      if (w >= 9) g[cy][w - 1 - cx] = '#';
      if (h >= 6) {
        g[cy - 1][cx] = '#';
        if (w >= 9) g[cy - 1][w - 1 - cx] = '#';
      }
    }
    return g;
  }

  if (pack.id === 'gears') {
    const template = rng.int(0, 2);
    if (template === 0) {
      if (h === 5 && rng.chance(0.45)) {
        const cx = rng.pick([2, Math.floor(w / 2)]);
        g[1][cx] = '#';
        if (rng.chance(0.5)) g[h - 2][w - 1 - cx] = '#';
      }
    } else if (template === 1 && h >= 6) {
      g[h - 2][w - 2] = '#';
      g[h - 2][w - 3] = '#';
      g[h - 2][1] = '#';
      g[h - 2][2] = '#';
    } else {
      const midX = Math.floor(w / 2);
      g[1][midX] = '#';
      g[h - 2][midX] = '#';
    }
    return g;
  }

  const style = rng.int(0, 2);
  if (style === 0) {
    const midX = Math.floor(w / 2);
    g[1][midX] = '#';
    g[h - 2][midX] = '#';
  } else if (style === 1 && h >= 6) {
    const midY = Math.floor(h / 2);
    for (let x = 2; x < w - 2; x++) {
      if (x !== Math.floor(w / 2)) g[midY][x] = rng.chance(0.5) ? '#' : '.';
    }
  } else {
    g[h - 2][1] = '#';
    g[h - 2][w - 2] = '#';
  }
  return g;
}

export function findPinchCells(
  g: string[][],
  turnstiles: readonly TurnstileDef[],
): Array<{ x: number; y: number; preferred: string[] }> {
  const h = g.length;
  const w = g[0].length;
  const isSolid = (x: number, y: number): boolean =>
    x < 0 || x >= w || y < 0 || y >= h || g[y][x] === '#' || g[y][x] === '~';

  const result: Array<{ x: number; y: number; preferred: string[] }> = [];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (!isFreeForEntity(g, x, y, turnstiles)) continue;
      const horizPinch =
        isSolid(x, y - 1) && isSolid(x, y + 1) && !isSolid(x - 1, y) && !isSolid(x + 1, y);
      const vertPinch =
        isSolid(x - 1, y) && isSolid(x + 1, y) && !isSolid(x, y - 1) && !isSolid(x, y + 1);
      if (horizPinch) result.push({ x, y, preferred: ['>', '<'] });
      else if (vertPinch) result.push({ x, y, preferred: ['^', 'v'] });
    }
  }
  return result;
}

export function generateSeedCandidate(rng: Rng, pack: PackConfig): LevelDef | null {
  const tierRoll = rng.next();
  const tier: SizeTier = tierRoll < 0.34 ? 'compact' : tierRoll < 0.67 ? 'tall' : 'wide';

  const sizes: readonly [number, number][] =
    tier === 'tall'
      ? [
          [9, 8],
          [10, 8],
          [10, 9],
          [11, 8],
          [11, 9],
        ]
      : tier === 'wide'
        ? [
            [11, 7],
            [12, 7],
            [13, 7],
          ]
        : [
            [9, 5],
            [10, 5],
            [9, 6],
            [10, 6],
          ];
  const [w, h] = rng.pick(sizes);
  const g = makeRoomSkeleton(rng, w, h, tier, pack);
  const turnstiles: TurnstileDef[] = [];

  const loopExit = pack.id === 'oneway' && rng.chance(0.32);
  const tallExit = tier === 'tall' && rng.chance(0.5);
  const exitX = loopExit ? 1 : tallExit ? Math.floor(w / 2) : w - 2;
  const exitY = loopExit ? h - 2 : tallExit ? h - 2 : rng.chance(0.55) ? 1 : rng.int(1, h - 2);
  g[exitY][exitX] = 'E';
  if (!loopExit && !tallExit && g[exitY][exitX - 1] === '#') g[exitY][exitX - 1] = '.';
  if (loopExit && g[exitY][exitX + 1] === '#') g[exitY][exitX + 1] = '.';
  if (tallExit && g[exitY - 1][exitX] === '#') g[exitY - 1][exitX] = '.';

  const tryPlaceTurnstile = (
    px: number,
    py: number,
    arms: readonly Direction[],
    linkGroup?: number,
  ): boolean => {
    if (px < 2 || px > w - 3 || py < 2 || py > h - 3) return false;
    if (g[py][px] === 'E' || g[py][px] === '1' || g[py][px] === '2') return false;
    if (turnstiles.some((t) => Math.abs(t.x - px) <= 1 && Math.abs(t.y - py) <= 1)) return false;

    for (const a of arms) {
      const ax = px + DIR_DELTA[a].x;
      const ay = py + DIR_DELTA[a].y;
      if (g[ay][ax] === '#' || g[ay][ax] === 'E') return false;
      if (
        turnstiles.some(
          (t) =>
            (t.x === ax && t.y === ay) ||
            t.arms.some((ta) => t.x + DIR_DELTA[ta].x === ax && t.y + DIR_DELTA[ta].y === ay),
        )
      ) {
        return false;
      }
    }

    g[py][px] = '*';
    turnstiles.push({
      x: px,
      y: py,
      arms: sortDirections(arms),
      ...(linkGroup !== undefined ? { linkGroup } : {}),
    });
    return true;
  };

  if (pack.id === 'gears') {
    const dualGroups = tier !== 'compact' && rng.chance(0.4);
    if (tier === 'tall') {
      const midX = Math.floor(w / 2);
      const r1 = Math.floor(h / 3);
      const r2 = h - 1 - r1;
      if (dualGroups) {
        g[2][2] = '.';
        g[2][w - 3] = '.';
        g[h - 3][2] = '.';
        g[h - 3][w - 3] = '.';
        tryPlaceTurnstile(2, 2, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
        tryPlaceTurnstile(w - 3, h - 3, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
        tryPlaceTurnstile(w - 3, 2, rng.pick(ARM_SHAPES.slice(0, 14)), 2);
        tryPlaceTurnstile(2, h - 3, rng.pick(ARM_SHAPES.slice(0, 14)), 2);
      } else {
        g[r1][midX] = '.';
        g[r2][midX] = '.';
        tryPlaceTurnstile(midX, r1, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
        tryPlaceTurnstile(midX, r2, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
      }
    } else if (tier === 'wide') {
      const py = Math.floor(h / 2);
      const p1x = Math.floor(w / 3);
      const p2x = w - 1 - p1x;
      if (dualGroups) {
        g[2][p1x] = '.';
        g[h - 3][p2x] = '.';
        g[h - 3][p1x] = '.';
        g[2][p2x] = '.';
        tryPlaceTurnstile(p1x, 2, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
        tryPlaceTurnstile(p2x, h - 3, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
        tryPlaceTurnstile(p1x, h - 3, rng.pick(ARM_SHAPES.slice(0, 14)), 2);
        tryPlaceTurnstile(p2x, 2, rng.pick(ARM_SHAPES.slice(0, 14)), 2);
      } else {
        g[py][p1x] = '.';
        g[py][p2x] = '.';
        tryPlaceTurnstile(p1x, py, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
        tryPlaceTurnstile(p2x, py, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
      }
    } else {
      const py = h === 5 ? 2 : Math.floor(h / 2);
      const layout = rng.int(0, 2);
      const p1x = layout === 0 ? Math.floor(w / 2) - 1 : layout === 1 ? 2 : 3;
      const p2x = layout === 0 ? p1x + 2 : layout === 1 ? w - 3 : Math.min(w - 3, 6);
      g[py][p1x] = '.';
      g[py][p2x] = '.';
      tryPlaceTurnstile(p1x, py, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
      tryPlaceTurnstile(p2x, py, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
    }
  } else if (pack.id === 'oneway') {
    const tsCount = rng.int(1, 2);
    for (let i = 0; i < tsCount; i++) {
      const px =
        i === 0
          ? rng.int(2, Math.max(2, Math.floor(w / 2) - 1))
          : rng.int(Math.min(w - 3, Math.floor(w / 2) + 1), w - 3);
      const py = h === 5 ? 2 : rng.int(2, h - 3);
      if (g[py][px] === '.') {
        tryPlaceTurnstile(px, py, rng.pick(ARM_SHAPES.slice(4, 14)));
      }
    }
  } else {
    const dualGroups = tier !== 'compact' && rng.chance(0.35);
    if (dualGroups) {
      g[2][2] = '.';
      g[h - 3][w - 3] = '.';
      g[2][w - 3] = '.';
      g[h - 3][2] = '.';
      tryPlaceTurnstile(2, 2, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
      tryPlaceTurnstile(w - 3, h - 3, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
      tryPlaceTurnstile(w - 3, 2, rng.pick(ARM_SHAPES.slice(0, 14)), 2);
      tryPlaceTurnstile(2, h - 3, rng.pick(ARM_SHAPES.slice(0, 14)), 2);
    } else if (tier === 'tall') {
      const midX = Math.floor(w / 2);
      const r1 = Math.floor(h / 3);
      const r2 = h - 1 - r1;
      g[r1][midX] = '.';
      g[r2][midX] = '.';
      tryPlaceTurnstile(midX, r1, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
      tryPlaceTurnstile(midX, r2, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
    } else {
      const py = h === 5 ? 2 : Math.floor(h / 2);
      const p1x = rng.int(2, Math.max(2, Math.floor(w / 2) - 1));
      const p2x = rng.chance(0.55) ? p1x + 2 : Math.min(w - 3, w - 1 - p1x);
      g[py][p1x] = '.';
      g[py][p2x] = '.';
      tryPlaceTurnstile(p1x, py, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
      tryPlaceTurnstile(p2x, py, rng.pick(ARM_SHAPES.slice(0, 14)), 1);
    }
  }

  const wantBlocks = pack.id === 'gears' ? rng.chance(0.55) : rng.chance(0.8);
  const blockLetters = ['A', 'B'];
  let bIdx = 0;

  if (wantBlocks) {
    const useBeam = rng.chance(0.38);
    if (useBeam && exitX >= 4) {
      const pitY = exitY;
      const pitX = exitX - 2;
      if (
        pitX >= 2 &&
        isFreeForEntity(g, pitX, pitY, turnstiles) &&
        isFreeForEntity(g, pitX + 1, pitY, turnstiles)
      ) {
        g[pitY][pitX] = '~';
        g[pitY][pitX + 1] = '~';
        for (let tries = 0; tries < 25; tries++) {
          const bx = rng.int(1, w - 4);
          const by = rng.int(1, h - 2);
          if (
            isFreeForEntity(g, bx, by, turnstiles) &&
            isFreeForEntity(g, bx + 1, by, turnstiles)
          ) {
            const letter = blockLetters[bIdx++];
            g[by][bx] = letter;
            g[by][bx + 1] = letter;
            break;
          }
        }
      }
    } else {
      const pitCount = rng.int(1, 2);
      for (let p = 0; p < pitCount && bIdx < blockLetters.length; p++) {
        const px = p === 0 && !loopExit && rng.chance(0.7) ? Math.max(1, exitX - 1) : rng.int(2, w - 3);
        const py = p === 0 && rng.chance(0.7) ? exitY : rng.int(1, h - 2);
        if (!isFreeForEntity(g, px, py, turnstiles)) continue;
        g[py][px] = '~';
        for (let tries = 0; tries < 25; tries++) {
          const bx = rng.int(1, w - 3);
          const by = rng.int(1, h - 2);
          if (isFreeForEntity(g, bx, by, turnstiles)) {
            g[by][bx] = blockLetters[bIdx++];
            break;
          }
        }
      }
    }
  }

  if (pack.id === 'oneway' || (pack.id === 'master' && rng.chance(0.7))) {
    const pinches = findPinchCells(g, turnstiles);
    let placedArrows = 0;
    if (pinches.length >= 2 && rng.chance(0.75)) {
      const a = pinches[0];
      const b = pinches[1];
      const dirA = rng.pick(a.preferred);
      const dirB =
        b.preferred.length === 2
          ? b.preferred.find((c) => c !== dirA) ?? rng.pick(b.preferred)
          : rng.pick(b.preferred);
      if (isSensibleArrowSpot(g, a.x, a.y, dirA)) {
        g[a.y][a.x] = dirA;
        placedArrows++;
      }
      if (isSensibleArrowSpot(g, b.x, b.y, dirB)) {
        g[b.y][b.x] = dirB;
        placedArrows++;
      }
    } else {
      for (const pinch of pinches) {
        if (placedArrows >= 2) break;
        const ch = rng.pick(pinch.preferred);
        if (isSensibleArrowSpot(g, pinch.x, pinch.y, ch)) {
          g[pinch.y][pinch.x] = ch;
          placedArrows++;
        }
      }
    }
    const targetArrows = pack.id === 'oneway' ? rng.int(1, 3) : 1;
    for (let tries = 0; tries < 20 && placedArrows < targetArrows; tries++) {
      const ax = rng.int(2, w - 3);
      const ay = rng.int(1, h - 2);
      const ch = rng.pick(ONEWAY_CHARS);
      if (g[ay][ax] === '.' && isSensibleArrowSpot(g, ax, ay, ch)) {
        g[ay][ax] = ch;
        placedArrows++;
      }
    }
  }

  let placedP1 = false;
  for (let tries = 0; tries < 30; tries++) {
    const px = tier === 'tall' ? rng.int(1, w - 2) : rng.int(1, Math.min(3, w - 3));
    const py = tier === 'tall' ? rng.int(1, 2) : rng.int(1, h - 2);
    if (isFreeForEntity(g, px, py, turnstiles)) {
      g[py][px] = '1';
      placedP1 = true;
      break;
    }
  }
  if (!placedP1) return null;

  if (pack.id === 'master') {
    let placedP2 = false;
    for (let tries = 0; tries < 30; tries++) {
      const px = tier === 'tall' ? rng.int(1, w - 2) : rng.int(Math.floor(w / 2), w - 2);
      const py = tier === 'tall' ? rng.int(Math.floor(h / 2), h - 2) : rng.int(1, h - 2);
      if (isFreeForEntity(g, px, py, turnstiles)) {
        g[py][px] = '2';
        placedP2 = true;
        break;
      }
    }
    if (!placedP2) return null;
  }

  const level: LevelDef = {
    id: `gen-${pack.id}-seed`,
    world: pack.worldId,
    name: 'Seed',
    grid: gridToStrings(g),
    ...(turnstiles.length > 0 ? { turnstiles } : {}),
  };

  try {
    parseLevel(level);
    return level;
  } catch {
    return null;
  }
}
