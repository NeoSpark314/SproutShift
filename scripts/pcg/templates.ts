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

  // 0. Large Multi-Chamber Templates (12x8, 13x8, 14x7, 14x8, 12x9, 11x9)
  if (tier === 'large') {
    const macro = rng.int(0, 3);
    if (macro === 0) {
      // Three-chamber grand hall with double dividers
      const d1 = Math.floor(w / 3);
      const d2 = w - 1 - d1;
      for (let y = 1; y < h - 1; y++) {
        g[y][d1] = '#';
        g[y][d2] = '#';
      }
      if (pack.id === 'gears' || (pack.id === 'master' && rng.chance(0.5))) {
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
      // Quad-chamber cross with corner portals
      const midX = Math.floor(w / 2);
      const midY = Math.floor(h / 2);
      for (let y = 1; y < h - 1; y++) g[y][midX] = '#';
      for (let x = 1; x < w - 1; x++) g[midY][x] = '#';
      g[1][midX] = '.';
      g[h - 2][midX] = '.';
      g[midY][2] = '.';
      g[midY][w - 3] = '.';
      return g;
    } else if (macro === 2) {
      // Courtyard ring around a central sanctum
      const rx1 = 3;
      const rx2 = w - 4;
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
      // Split-level terraced gallery with pillars
      const midY = Math.floor(h / 2);
      for (let x = 2; x < w - 2; x++) {
        if (x !== Math.floor(w / 3) && x !== w - 1 - Math.floor(w / 3)) {
          g[midY][x] = '#';
        }
      }
      g[2][Math.floor(w / 2)] = '#';
      g[h - 3][Math.floor(w / 2)] = '#';
      return g;
    }
  }

  // 1. Tall / Square Portrait-Friendly Architectural Templates (9x8, 10x8, 10x9, 11x8)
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

type ShapeOffsets = readonly (readonly [number, number])[];

const POLYOMINO_SHAPES: readonly ShapeOffsets[] = [
  [[0, 0], [1, 0]], // 2x1 horizontal beam
  [[0, 0], [0, 1]], // 1x2 vertical beam
  [[0, 0], [1, 0], [2, 0]], // 3x1 long timber
  [[0, 0], [0, 1], [0, 2]], // 1x3 tall timber
  [[0, 0], [1, 0], [0, 1], [1, 1]], // 2x2 big square
  [[0, 0], [1, 0], [0, 1]], // L-shape (TL)
  [[0, 0], [1, 0], [1, 1]], // L-shape (TR)
];

function tryPlaceShape(
  g: string[][],
  w: number,
  h: number,
  turnstiles: readonly TurnstileDef[],
  shape: ShapeOffsets,
  char: string,
  ox: number,
  oy: number,
): boolean {
  for (const [dx, dy] of shape) {
    const x = ox + dx;
    const y = oy + dy;
    if (x < 1 || x >= w - 1 || y < 1 || y >= h - 1) return false;
    if (!isFreeForEntity(g, x, y, turnstiles)) return false;
  }
  for (const [dx, dy] of shape) {
    g[oy + dy][ox + dx] = char;
  }
  return true;
}

interface MoatComboSpec {
  /** Pit cells relative to (moatX, midY) that must be bridged. */
  readonly pits: ShapeOffsets;
  /** Complementary block shapes placed in the maneuvering yard. */
  readonly blocks: readonly ShapeOffsets[];
  /** Width of the moat trench (tiles right of moatX). */
  readonly spanX: number;
  /** Height of the moat trench (tiles below midY). */
  readonly spanY: number;
}

const MOAT_COMBOS: readonly MoatComboSpec[] = [
  // 1. 3-tile bridge: 2x1 timber + 1x1 stone
  {
    pits: [[0, 0], [1, 0], [2, 0]],
    blocks: [
      [[0, 0], [1, 0]],
      [[0, 0]],
    ],
    spanX: 3,
    spanY: 1,
  },
  // 2. 2x2 pit bay + 1-tile lip: 2x2 big square + 1x1 stone
  {
    pits: [[0, 0], [1, 0], [0, 1], [1, 1], [2, 0]],
    blocks: [
      [[0, 0], [1, 0], [0, 1], [1, 1]],
      [[0, 0]],
    ],
    spanX: 3,
    spanY: 2,
  },
  // 3. 2x2 pit bay: L-block (3 tiles) + 1x1 keystone
  {
    pits: [[0, 0], [1, 0], [0, 1], [1, 1]],
    blocks: [
      [[0, 0], [1, 0], [0, 1]],
      [[0, 0]],
    ],
    spanX: 2,
    spanY: 2,
  },
  // 4. 2x2 pit bay: twin 2x1 beams
  {
    pits: [[0, 0], [1, 0], [0, 1], [1, 1]],
    blocks: [
      [[0, 0], [1, 0]],
      [[0, 0], [1, 0]],
    ],
    spanX: 2,
    spanY: 2,
  },
  // 5. 3x1 + 1x1 long causeway (4-tile bridge)
  {
    pits: [[0, 0], [1, 0], [2, 0], [3, 0]],
    blocks: [
      [[0, 0], [1, 0], [2, 0]],
      [[0, 0]],
    ],
    spanX: 4,
    spanY: 1,
  },
  // 6. Dual 1x2 vertical beams across a 2x2 trench
  {
    pits: [[0, 0], [1, 0], [0, 1], [1, 1]],
    blocks: [
      [[0, 0], [0, 1]],
      [[0, 0], [0, 1]],
    ],
    spanX: 2,
    spanY: 2,
  },
  // 7. 3-block combo: 2x1 beam + two 1x1 stones across a 4-tile trench
  {
    pits: [[0, 0], [1, 0], [2, 0], [1, 1]],
    blocks: [
      [[0, 0], [1, 0]],
      [[0, 0]],
      [[0, 0]],
    ],
    spanX: 3,
    spanY: 2,
  },
];

/**
 * Generates a "Moat & Yard" block-combination puzzle:
 * An open maneuvering yard with 2-3 complementary blocks (including 2x1, 1x2, 3x1, 2x2, L-shapes)
 * that must be routed around pillars and combined to bridge a composite pit moat,
 * integrated with the world's signature mechanic (gears, one-way valves, or 2-sprout co-op).
 */
function generateMoatComboCandidate(
  rng: Rng,
  pack: PackConfig,
  tier: SizeTier,
  w: number,
  h: number,
): LevelDef | null {
  if (w < 10 || h < 6) return null;

  const g: string[][] = [];
  for (let y = 0; y < h; y++) {
    const row: string[] = [];
    for (let x = 0; x < w; x++) {
      row.push(x === 0 || y === 0 || x === w - 1 || y === h - 1 ? '#' : '.');
    }
    g.push(row);
  }

  const turnstiles: TurnstileDef[] = [];
  const tryPlaceTs = (
    px: number,
    py: number,
    arms: readonly Direction[],
    linkGroup?: number,
  ): boolean => {
    if (px < 2 || px > w - 3 || py < 2 || py > h - 3) return false;
    if (g[py][px] !== '.') return false;
    if (turnstiles.some((t) => Math.abs(t.x - px) <= 1 && Math.abs(t.y - py) <= 1)) return false;
    for (const a of arms) {
      const ax = px + DIR_DELTA[a].x;
      const ay = py + DIR_DELTA[a].y;
      if (g[ay]?.[ax] !== '.') return false;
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

  // Pick a composite moat pattern that fits comfortably
  const eligibleCombos = MOAT_COMBOS.filter(
    (c) => c.spanX <= w - 7 && c.spanY <= h - 4 && (tier !== 'compact' || c.blocks.length <= 2),
  );
  if (eligibleCombos.length === 0) return null;
  const combo = rng.pick(eligibleCombos);

  // Reserve a right-side chamber (3-4 cols for gears/master exit gate, 2-3 cols for oneway)
  const rightChamberW = pack.id === 'gears' || pack.id === 'master' ? 3 : 2;
  const moatX = w - 1 - rightChamberW - combo.spanX;
  if (moatX < 5) return null; // Need at least 4-tile-wide open yard on the left

  const midY = rng.int(2, Math.max(2, h - 2 - combo.spanY));

  // Build the solid wall barrier across the moat columns so the player MUST bridge the pit trench
  for (let y = 1; y < h - 1; y++) {
    for (let dx = 0; dx < combo.spanX; dx++) {
      g[y][moatX + dx] = '#';
    }
  }
  // Carve the composite pit trench
  for (const [dx, dy] of combo.pits) {
    g[midY + dy][moatX + dx] = '~';
  }
  // Ensure clean entry on left of moat and clean exit on right of moat
  g[midY][moatX - 1] = '.';
  g[midY][moatX + combo.spanX] = '.';

  // Place Exit in the right chamber
  const exitX = w - 2;
  const exitY = rng.chance(0.6) ? midY : rng.int(1, h - 2);
  g[exitY][exitX] = 'E';

  // Integrate pack-specific mechanism
  if (pack.id === 'gears' || pack.id === 'master') {
    // Gate turnstile on the right chamber + coupled driver turnstile in the left yard
    const rightTsX = w - 3;
    const rightTsY = Math.max(2, Math.min(h - 3, exitY === 1 ? 2 : exitY === h - 2 ? h - 3 : exitY));
    const yardTsX = rng.int(2, Math.max(2, moatX - 3));
    const yardTsY = rng.chance(0.5) ? 2 : h - 3;

    // Make sure right turnstile sits between moat exit and E
    if (rightTsX > moatX + combo.spanX - 1) {
      tryPlaceTs(rightTsX, rightTsY, rng.pick(ARM_SHAPES.slice(4, 14)), 1);
      tryPlaceTs(yardTsX, yardTsY, rng.pick(ARM_SHAPES.slice(4, 14)), 1);
    }
  }

  if (pack.id === 'oneway' || (pack.id === 'master' && rng.chance(0.55))) {
    // Place a one-way valve either right after the moat or in a yard divider pinch
    const afterMoatX = moatX + combo.spanX;
    if (afterMoatX < exitX && g[midY][afterMoatX] === '.') {
      // Narrow the right chamber into a pinch around (afterMoatX, midY)
      if (midY - 1 >= 1 && g[midY - 1][afterMoatX] === '.') g[midY - 1][afterMoatX] = '#';
      if (midY + 1 <= h - 2 && g[midY + 1][afterMoatX] === '.') g[midY + 1][afterMoatX] = '#';
      if (isSensibleArrowSpot(g, afterMoatX, midY, '>')) {
        g[midY][afterMoatX] = '>';
      }
    }
    // Optionally add a 1-tile divider with a one-way valve inside the yard for routing depth
    if (pack.id === 'oneway' && h >= 7 && rng.chance(0.65)) {
      const divY = midY >= 4 ? midY - 2 : midY + 2;
      if (divY >= 2 && divY <= h - 3) {
        const arrowX = rng.int(2, Math.max(2, moatX - 3));
        const arrowCh = rng.pick(['^', 'v']);
        if (g[divY][arrowX] === '.' && isSensibleArrowSpot(g, arrowX, divY, arrowCh)) {
          g[divY][arrowX] = arrowCh;
          if (arrowX - 1 >= 2 && g[divY][arrowX - 1] === '.') g[divY][arrowX - 1] = '#';
          if (arrowX + 1 <= moatX - 2 && g[divY][arrowX + 1] === '.') g[divY][arrowX + 1] = '#';
        }
      }
    }
  }

  // Place complementary blocks in the open maneuvering yard with wall clearance when possible
  const blockLetters = ['A', 'B', 'C'];
  let placedBlocks = 0;
  for (let i = 0; i < combo.blocks.length; i++) {
    const shape = combo.blocks[i];
    const letter = blockLetters[i];
    let placed = false;
    // Prefer interior spots with 1-tile clearance around the block so player can push from any side
    for (let tries = 0; tries < 35; tries++) {
      const bx = rng.int(2, Math.max(2, moatX - 3));
      const by = rng.int(2, Math.max(2, h - 3));
      if (tryPlaceShape(g, w, h, turnstiles, shape, letter, bx, by)) {
        placed = true;
        placedBlocks++;
        break;
      }
    }
    if (!placed) {
      for (let tries = 0; tries < 25; tries++) {
        const bx = rng.int(1, Math.max(1, moatX - 2));
        const by = rng.int(1, h - 2);
        if (tryPlaceShape(g, w, h, turnstiles, shape, letter, bx, by)) {
          placed = true;
          placedBlocks++;
          break;
        }
      }
    }
    if (!placed) return null;
  }
  if (placedBlocks < 2) return null;

  // Add 1-2 light interior pillars in the yard to encourage multi-direction routing
  const pillarCount = tier === 'large' ? rng.int(1, 2) : rng.chance(0.5) ? 1 : 0;
  for (let p = 0; p < pillarCount; p++) {
    const px = rng.int(2, Math.max(2, moatX - 3));
    const py = rng.int(2, Math.max(2, h - 3));
    if (py !== midY && isFreeForEntity(g, px, py, turnstiles)) {
      g[py][px] = '#';
    }
  }

  // Place Player 1 in the maneuvering yard
  let placedP1 = false;
  for (let tries = 0; tries < 30; tries++) {
    const px = rng.int(1, Math.max(1, moatX - 2));
    const py = rng.int(1, h - 2);
    if (isFreeForEntity(g, px, py, turnstiles)) {
      g[py][px] = '1';
      placedP1 = true;
      break;
    }
  }
  if (!placedP1) return null;

  // For Deep Vault (master), prefer placing Player 2 across the moat to drive co-op gear/bridge interplay
  if (pack.id === 'master') {
    let placedP2 = false;
    for (let tries = 0; tries < 30; tries++) {
      const onRight = rng.chance(0.75);
      const px = onRight
        ? rng.int(moatX + combo.spanX, w - 2)
        : rng.int(1, Math.max(1, moatX - 2));
      const py = rng.int(1, h - 2);
      if (isFreeForEntity(g, px, py, turnstiles)) {
        g[py][px] = '2';
        placedP2 = true;
        break;
      }
    }
    if (!placedP2) return null;
  }

  const level: LevelDef = {
    id: `gen-${pack.id}-moat`,
    world: pack.worldId,
    name: 'Moat Seed',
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

export function generateSeedCandidate(rng: Rng, pack: PackConfig): LevelDef | null {
  const tierRoll = rng.next();
  const tier: SizeTier =
    tierRoll < 0.24 ? 'compact' : tierRoll < 0.48 ? 'tall' : tierRoll < 0.72 ? 'wide' : 'large';

  const sizes: readonly [number, number][] =
    tier === 'large'
      ? [
          [12, 8],
          [13, 8],
          [14, 7],
          [14, 8],
          [12, 9],
          [11, 9],
        ]
      : tier === 'tall'
        ? [
            [9, 8],
            [10, 8],
            [10, 9],
            [11, 8],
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

  // Frequently generate dedicated "Moat & Yard" multi-block combination puzzles
  const moatChance = tier === 'large' ? 0.55 : tier === 'wide' ? 0.48 : tier === 'tall' ? 0.4 : 0.25;
  if (rng.chance(moatChance)) {
    const moatLevel = generateMoatComboCandidate(rng, pack, tier, w, h);
    if (moatLevel) return moatLevel;
  }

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
    const dualGroups = tier === 'large' ? rng.chance(0.65) : tier !== 'compact' && rng.chance(0.4);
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
    } else if (tier === 'wide' || tier === 'large') {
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
    const tsCount = tier === 'large' ? rng.int(2, 3) : rng.int(1, 2);
    for (let i = 0; i < tsCount; i++) {
      const px =
        i === 0
          ? rng.int(2, Math.max(2, Math.floor(w / 2) - 1))
          : i === 1
            ? rng.int(Math.min(w - 3, Math.floor(w / 2) + 1), w - 3)
            : rng.int(3, Math.max(3, w - 4));
      const py = h === 5 ? 2 : rng.int(2, h - 3);
      if (g[py][px] === '.') {
        tryPlaceTurnstile(px, py, rng.pick(ARM_SHAPES.slice(4, 14)));
      }
    }
  } else {
    const dualGroups = tier === 'large' ? rng.chance(0.55) : tier !== 'compact' && rng.chance(0.35);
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

  const wantBlocks =
    tier === 'large'
      ? rng.chance(0.88)
      : pack.id === 'gears'
        ? rng.chance(0.65)
        : rng.chance(0.82);
  const blockLetters = tier === 'compact' ? ['A', 'B'] : ['A', 'B', 'C'];
  let bIdx = 0;

  if (wantBlocks) {
    // On larger boards, frequently include a multi-tile polyomino (2x1, 1x2, 3x1, 2x2, or L-shape)
    const useLargeShape =
      tier === 'large' ? rng.chance(0.72) : tier !== 'compact' ? rng.chance(0.55) : rng.chance(0.35);

    if (useLargeShape && bIdx < blockLetters.length) {
      const allowedShapes =
        tier === 'compact'
          ? POLYOMINO_SHAPES.slice(0, 2)
          : tier === 'large'
            ? POLYOMINO_SHAPES
            : POLYOMINO_SHAPES.slice(0, 6);
      const shape = rng.pick(allowedShapes);

      // Place a matching pit cluster first (preferring near exit or mid-board choke)
      let pitPlaced = false;
      const preferPitSpots: Array<[number, number]> = [];
      if (!loopExit && exitX >= 4) {
        preferPitSpots.push([exitX - 2, exitY], [exitX - 3, exitY], [exitX - 2, Math.max(1, exitY - 1)]);
      }
      for (const [px, py] of preferPitSpots) {
        if (tryPlaceShape(g, w, h, turnstiles, shape, '~', px, py)) {
          pitPlaced = true;
          break;
        }
      }
      for (let tries = 0; tries < 22 && !pitPlaced; tries++) {
        const px = rng.int(2, w - 3);
        const py = rng.int(1, h - 2);
        if (tryPlaceShape(g, w, h, turnstiles, shape, '~', px, py)) {
          pitPlaced = true;
        }
      }

      if (pitPlaced) {
        const letter = blockLetters[bIdx];
        for (let tries = 0; tries < 32; tries++) {
          const bx = rng.int(1, w - 3);
          const by = rng.int(1, h - 2);
          if (tryPlaceShape(g, w, h, turnstiles, shape, letter, bx, by)) {
            bIdx++;
            break;
          }
        }
      }
    }

    // Add 1-2 additional companion blocks (single stones or 2-tile beams) on larger boards
    const extraTarget =
      tier === 'large'
        ? rng.int(1, 2)
        : tier !== 'compact'
          ? rng.int(1, 2)
          : bIdx === 0
            ? rng.int(1, 2)
            : 0;

    for (let p = 0; p < extraTarget && bIdx < blockLetters.length; p++) {
      const useExtraBeam = tier === 'large' && rng.chance(0.4);
      const extraShape: ShapeOffsets = useExtraBeam
        ? rng.pick(POLYOMINO_SHAPES.slice(0, 2))
        : [[0, 0]];

      let pitPlaced = false;
      if (p === 0 && bIdx === 0 && !loopExit && rng.chance(0.65)) {
        pitPlaced = tryPlaceShape(g, w, h, turnstiles, extraShape, '~', Math.max(1, exitX - 1), exitY);
      }
      for (let tries = 0; tries < 20 && !pitPlaced; tries++) {
        const px = rng.int(2, w - 3);
        const py = rng.int(1, h - 2);
        if (tryPlaceShape(g, w, h, turnstiles, extraShape, '~', px, py)) {
          pitPlaced = true;
        }
      }
      if (!pitPlaced) continue;

      const letter = blockLetters[bIdx];
      for (let tries = 0; tries < 25; tries++) {
        const bx = rng.int(1, w - 3);
        const by = rng.int(1, h - 2);
        if (tryPlaceShape(g, w, h, turnstiles, extraShape, letter, bx, by)) {
          bIdx++;
          break;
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
