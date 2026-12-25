import { Block, DIR_DELTA, GameState, Player, Pos } from '../engine/types.ts';
import {
  BoardMetrics,
  DepthRenderItem,
  dirToAngle,
  PlayerVisual,
  roundedRectPath,
} from './animations.ts';
import { ProceduralTextures } from './textures.ts';
import {
  LINK_GROUP_PALETTES,
  LinkGroupPalette,
  PLAYER_PALETTES,
  WorldTheme,
} from './themes.ts';

export function drawEntityShadows(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  m: BoardMetrics,
  blockOffsets: Map<string, { dx: number; dy: number }>,
  turnstileAngles: Map<string, number>,
  playerVisuals: readonly PlayerVisual[],
): void {
  const { tileSize: ts, offsetX: ox, offsetY: oy } = m;
  const pad = Math.max(2, ts * 0.065);
  const armThickness = Math.max(8, ts * 0.34);
  const armLen = ts * 1.32;

  ctx.save();
  ctx.fillStyle = 'rgba(10, 14, 12, 0.27)';

  // Block shadows
  for (const block of state.blocks) {
    const off = blockOffsets.get(block.id) ?? { dx: 0, dy: 0 };
    const cellSet = new Set(block.cells.map((c) => `${c.x},${c.y}`));
    const has = (x: number, y: number): boolean => cellSet.has(`${x},${y}`);
    for (const c of block.cells) {
      const x = ox + (c.x + off.dx) * ts;
      const y = oy + (c.y + off.dy) * ts;
      const l = has(c.x - 1, c.y) ? 0 : pad;
      const r = has(c.x + 1, c.y) ? 0 : pad;
      const t = has(c.x, c.y - 1) ? 0 : pad;
      const b = has(c.x, c.y + 1) ? 0 : pad;
      roundedRectPath(ctx, x + l + 2, y + t + 5, ts - l - r, ts - t - b, 6);
      ctx.fill();
    }
  }

  // Turnstile shadows
  for (const t of state.turnstiles) {
    const angleOffset = turnstileAngles.get(t.id) ?? 0;
    const cx = ox + (t.pivot.x + 0.5) * ts;
    const cy = oy + (t.pivot.y + 0.5) * ts;
    ctx.save();
    ctx.translate(cx, cy + 4);
    for (const arm of t.arms) {
      ctx.save();
      ctx.rotate(dirToAngle(arm) + angleOffset);
      roundedRectPath(ctx, 0, -armThickness * 0.5, armLen, armThickness, armThickness * 0.42);
      ctx.fill();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, ts * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Player ground selection rings & drop shadows
  const remainingCount = state.players.filter((pl) => !pl.exited).length;
  for (const pv of playerVisuals) {
    const palette = PLAYER_PALETTES[(pv.player.id - 1) % PLAYER_PALETTES.length];
    const cx = ox + (pv.gx + 0.5) * ts;
    const cy = oy + (pv.gy + 0.5) * ts;

    if (pv.isActive && remainingCount > 1) {
      ctx.save();
      ctx.strokeStyle = palette.ring;
      ctx.lineWidth = Math.max(2, ts * 0.06);
      ctx.beginPath();
      ctx.ellipse(cx, cy + ts * 0.16, ts * 0.38, ts * 0.25, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (pv.isActive) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = Math.max(1.5, ts * 0.04);
      ctx.beginPath();
      ctx.ellipse(cx, cy + ts * 0.18, ts * 0.33, ts * 0.21, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = 'rgba(8, 12, 10, 0.3)';
    const shadowScale = Math.max(0.65, 1 - pv.hop / (ts * 0.6));
    ctx.beginPath();
    ctx.ellipse(
      cx,
      cy + ts * 0.2,
      ts * 0.3 * shadowScale,
      ts * 0.17 * shadowScale,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.restore();
}

export function collectWallItems(
  items: DepthRenderItem[],
  ctx: CanvasRenderingContext2D,
  state: GameState,
  m: BoardMetrics,
  theme: WorldTheme,
  textures: ProceduralTextures,
): void {
  const { tileSize: ts, offsetX: ox, offsetY: oy, depth } = m;
  const isWall = (x: number, y: number): boolean =>
    x >= 0 &&
    x < state.width &&
    y >= 0 &&
    y < state.height &&
    state.tiles[y * state.width + x] === 'wall';

  for (let y = 0; y < state.height; y++) {
    let hasWallInRow = false;
    for (let x = 0; x < state.width; x++) {
      if (isWall(x, y)) {
        hasWallInRow = true;
        break;
      }
    }
    if (!hasWallInRow) continue;

    const rowY = y;
    items.push({
      sortY: rowY,
      tie: 1,
      draw: () => {
        for (let x = 0; x < state.width; x++) {
          if (!isWall(x, rowY)) continue;
          const px = ox + x * ts;
          const py = oy + rowY * ts;
          const wallSouth = isWall(x, rowY + 1);
          const wallNorth = isWall(x, rowY - 1);
          const wallWest = isWall(x - 1, rowY);
          const wallEast = isWall(x + 1, rowY);

          if (!wallSouth) {
            ctx.fillStyle = theme.wallSide;
            ctx.fillRect(px, py + ts - depth, ts, depth);
            ctx.fillStyle = theme.wallBorder;
            ctx.fillRect(px, py + ts - 2, ts, 2);
          }

          const topY = py - depth;
          const capH = wallSouth ? ts + 1 : ts;
          ctx.fillStyle = theme.wallTop;
          ctx.fillRect(px, topY, ts + (wallEast ? 1 : 0), capH);

          if (textures.stonePattern) {
            ctx.fillStyle = textures.stonePattern;
            ctx.fillRect(px, topY, ts, capH);
          }

          const bevel = Math.max(2, ts * 0.08);
          if (!wallNorth) {
            ctx.fillStyle = theme.wallHighlight;
            ctx.fillRect(px, topY, ts, bevel);
          }
          if (!wallWest) {
            ctx.fillStyle = theme.wallHighlight;
            ctx.fillRect(px, topY, bevel * 0.85, capH);
          }
          if (!wallSouth) {
            ctx.fillStyle = 'rgba(74, 53, 37, 0.14)';
            ctx.fillRect(px, topY + ts - bevel, ts, bevel);
          }
          if (!wallEast) {
            ctx.fillStyle = 'rgba(74, 53, 37, 0.12)';
            ctx.fillRect(px + ts - bevel * 0.85, topY, bevel * 0.85, capH);
          }

          // Hand-drawn picture-book ink outline along exposed outer edges of wall clusters
          ctx.strokeStyle = theme.ink;
          ctx.lineWidth = 2;
          ctx.beginPath();
          if (!wallNorth) {
            ctx.moveTo(px, topY + 0.5);
            ctx.lineTo(px + ts, topY + 0.5);
          }
          if (!wallSouth) {
            ctx.moveTo(px, topY + ts - 0.5);
            ctx.lineTo(px + ts, topY + ts - 0.5);
          }
          if (!wallWest) {
            ctx.moveTo(px + 0.5, topY);
            ctx.lineTo(px + 0.5, topY + capH);
          }
          if (!wallEast) {
            ctx.moveTo(px + ts - 0.5, topY);
            ctx.lineTo(px + ts - 0.5, topY + capH);
          }
          ctx.stroke();

          // Cute simplified hand-drawn moss puffs (courtyard/cloister)
          const decorHash = (x * 37 + rowY * 73) % 11;
          if ((theme.id === 'courtyard' || theme.id === 'cloister') && !wallSouth && decorHash < 2) {
            const mx = px + ts * (0.28 + decorHash * 0.34);
            const my = topY + ts - bevel * 0.55;
            ctx.fillStyle = '#85c774';
            ctx.beginPath();
            ctx.ellipse(mx, my, ts * 0.14, ts * 0.075, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = theme.ink;
            ctx.lineWidth = 1.3;
            ctx.stroke();
          }
        }
      },
    });
  }
}

export function collectBlockItems(
  items: DepthRenderItem[],
  ctx: CanvasRenderingContext2D,
  state: GameState,
  m: BoardMetrics,
  theme: WorldTheme,
  textures: ProceduralTextures,
  blockOffsets: Map<string, { dx: number; dy: number }>,
): void {
  const { tileSize: ts, offsetX: ox, offsetY: oy, depth } = m;
  const blockDepth = Math.round(depth * 0.86);
  const pad = Math.max(2, ts * 0.065);

  for (const block of state.blocks) {
    const palette = theme.blocks[block.colorIndex % theme.blocks.length];
    const off = blockOffsets.get(block.id) ?? { dx: 0, dy: 0 };
    const animX = off.dx * ts;
    const animY = off.dy * ts;
    const cellSet = new Set(block.cells.map((c) => `${c.x},${c.y}`));
    const has = (x: number, y: number): boolean => cellSet.has(`${x},${y}`);

    const rowsMap = new Map<number, Pos[]>();
    for (const c of block.cells) {
      const list = rowsMap.get(c.y) ?? [];
      list.push(c);
      rowsMap.set(c.y, list);
    }

    for (const [gridRow, rowCells] of rowsMap.entries()) {
      items.push({
        sortY: gridRow + off.dy,
        tie: 2,
        draw: () => {
          drawBlockRowSlice(
            ctx,
            block,
            rowCells,
            has,
            palette,
            textures,
            ox + animX,
            oy + animY,
            ts,
            blockDepth,
            pad,
          );
        },
      });
    }
  }
}

function drawBlockRowSlice(
  ctx: CanvasRenderingContext2D,
  block: Block,
  rowCells: readonly Pos[],
  has: (x: number, y: number) => boolean,
  palette: WorldTheme['blocks'][number],
  textures: ProceduralTextures,
  baseX: number,
  baseY: number,
  ts: number,
  blockDepth: number,
  pad: number,
): void {
  for (const c of rowCells) {
    if (has(c.x, c.y + 1)) continue;
    const x = baseX + c.x * ts;
    const y = baseY + c.y * ts;
    const l = has(c.x - 1, c.y) ? 0 : pad;
    const r = has(c.x + 1, c.y) ? 0 : pad;
    ctx.fillStyle = palette.side;
    roundedRectPath(
      ctx,
      x + l,
      y + ts - pad - blockDepth - 2,
      ts - l - r,
      blockDepth + 2,
      5,
    );
    ctx.fill();

    ctx.fillStyle = palette.border;
    ctx.fillRect(x + l + 2, y + ts - pad - 2, ts - l - r - 4, 2);
  }

  for (const c of rowCells) {
    const x = baseX + c.x * ts;
    const y = baseY + c.y * ts - blockDepth;
    const l = has(c.x - 1, c.y) ? 0 : pad;
    const r = has(c.x + 1, c.y) ? 0 : pad;
    const t = has(c.x, c.y - 1) ? 0 : pad;
    const b = has(c.x, c.y + 1) ? 0 : pad;
    const w = ts - l - r + (has(c.x + 1, c.y) ? 1 : 0);
    const h = ts - t - b + (has(c.x, c.y + 1) ? 1 : 0);

    ctx.fillStyle = palette.top;
    roundedRectPath(
      ctx,
      x + l,
      y + t,
      w,
      h,
      has(c.x - 1, c.y) || has(c.x + 1, c.y) || has(c.x, c.y - 1) || has(c.x, c.y + 1) ? 3 : 6,
    );
    ctx.fill();

    if (textures.woodPattern) {
      ctx.fillStyle = textures.woodPattern;
      ctx.fillRect(x + l, y + t, w, h);
    }

    const bev = Math.max(2, ts * 0.065);
    if (!has(c.x, c.y - 1)) {
      ctx.fillStyle = palette.topHighlight;
      ctx.fillRect(x + l + 2, y + t + 1, Math.max(0, w - 4), bev);
    }
    if (!has(c.x, c.y + 1)) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
      ctx.fillRect(x + l + 2, y + t + h - bev, Math.max(0, w - 4), bev);
    }

    ctx.strokeStyle = palette.inlay;
    ctx.lineWidth = Math.max(1.2, ts * 0.032);
    const inset = ts * 0.2;
    if (block.cells.length === 1) {
      roundedRectPath(ctx, x + inset, y + inset, ts - inset * 2, ts - inset * 2, 4);
      ctx.stroke();
    } else {
      ctx.fillStyle = palette.inlay;
      if (has(c.x + 1, c.y)) {
        ctx.fillRect(x + ts - ts * 0.14, y + ts * 0.36, ts * 0.28, ts * 0.28);
      }
      if (has(c.x, c.y - 1)) {
        ctx.fillRect(x + ts * 0.36, y - ts * 0.14, ts * 0.28, ts * 0.28);
      }
    }

    ctx.save();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 2.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (!has(c.x, c.y - 1)) {
      ctx.moveTo(x + l, y + t);
      ctx.lineTo(x + ts - r, y + t);
    }
    if (!has(c.x, c.y + 1)) {
      ctx.moveTo(x + l, y + ts - b);
      ctx.lineTo(x + ts - r, y + ts - b);
    }
    if (!has(c.x - 1, c.y)) {
      ctx.moveTo(x + l, y + t);
      ctx.lineTo(x + l, y + ts - b);
    }
    if (!has(c.x + 1, c.y)) {
      ctx.moveTo(x + ts - r, y + t);
      ctx.lineTo(x + ts - r, y + ts - b);
    }
    ctx.stroke();
    ctx.restore();
  }
}

export function collectTurnstileItems(
  items: DepthRenderItem[],
  ctx: CanvasRenderingContext2D,
  state: GameState,
  m: BoardMetrics,
  theme: WorldTheme,
  turnstileAngles: Map<string, number>,
): void {
  const { tileSize: ts, offsetX: ox, offsetY: oy, depth } = m;
  const lift = depth * 0.72;
  const armThickness = Math.max(8, ts * 0.34);
  const armLen = ts * 1.32;

  for (const t of state.turnstiles) {
    const angleOffset = turnstileAngles.get(t.id) ?? 0;
    const cx = ox + (t.pivot.x + 0.5) * ts;
    const cy = oy + (t.pivot.y + 0.5) * ts;
    const linkPal =
      t.linkGroup !== undefined
        ? LINK_GROUP_PALETTES[(t.linkGroup - 1) % LINK_GROUP_PALETTES.length]
        : null;

    for (const arm of t.arms) {
      const angle = dirToAngle(arm) + angleOffset;
      const armSortY = t.pivot.y + Math.sin(angle) * 0.45;
      items.push({
        sortY: armSortY,
        tie: 3,
        draw: () => {
          drawTurnstileArm(ctx, cx, cy, angle, lift, armLen, armThickness, ts, theme, linkPal);
        },
      });
    }

    items.push({
      sortY: t.pivot.y + 0.5,
      tie: 4,
      draw: () => {
        drawTurnstileHub(ctx, cx, cy, lift, ts, theme, linkPal, angleOffset);
      },
    });
  }
}

function drawTurnstileArm(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  angle: number,
  lift: number,
  armLen: number,
  armThickness: number,
  ts: number,
  theme: WorldTheme,
  linkPal: LinkGroupPalette | null,
): void {
  ctx.save();
  ctx.translate(cx, cy - lift * 0.25);
  ctx.rotate(angle);
  ctx.fillStyle = theme.armSide;
  roundedRectPath(ctx, 0, -armThickness * 0.5, armLen, armThickness, armThickness * 0.42);
  ctx.fill();
  ctx.strokeStyle = theme.ink;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(cx, cy - lift);
  ctx.rotate(angle);

  ctx.fillStyle = theme.armTop;
  roundedRectPath(ctx, 0, -armThickness * 0.5, armLen, armThickness, armThickness * 0.42);
  ctx.fill();
  ctx.strokeStyle = theme.ink;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 245, 224, 0.2)';
  roundedRectPath(
    ctx,
    ts * 0.16,
    -armThickness * 0.32,
    armLen - ts * 0.34,
    armThickness * 0.26,
    3,
  );
  ctx.fill();

  ctx.fillStyle = linkPal ? linkPal.metal : theme.armTip;
  ctx.beginPath();
  ctx.arc(armLen - armThickness * 0.48, 0, armThickness * 0.32, 0, Math.PI * 2);
  ctx.fill();

  if (linkPal) {
    ctx.fillStyle = linkPal.highlight;
    ctx.beginPath();
    ctx.arc(
      armLen - armThickness * 0.52,
      -armThickness * 0.08,
      armThickness * 0.12,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.restore();
}

function drawTurnstileHub(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  lift: number,
  ts: number,
  theme: WorldTheme,
  linkPal: LinkGroupPalette | null,
  angleOffset: number,
): void {
  const hubR = ts * 0.31;
  const metal = linkPal ? linkPal.metal : theme.pivotMetal;
  const highlight = linkPal ? linkPal.highlight : theme.pivotHighlight;
  const side = linkPal ? linkPal.side : theme.pivotSide;

  ctx.fillStyle = side;
  ctx.beginPath();
  ctx.arc(cx, cy - lift * 0.2, hubR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(cx - hubR, cy - lift * 1.15, hubR * 2, lift * 0.95);

  if (linkPal) {
    const teeth = 8;
    const outerR = hubR * 1.18;
    const innerR = hubR * 0.86;
    const capY = cy - lift * 1.15;

    ctx.save();
    ctx.translate(cx, capY);
    ctx.rotate(angleOffset);

    ctx.fillStyle = side;
    ctx.beginPath();
    for (let i = 0; i < teeth * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i * Math.PI) / teeth;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r + 2.5;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = metal;
    ctx.beginPath();
    for (let i = 0; i < teeth * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i * Math.PI) / teeth;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 1.8;
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.fillStyle = highlight;
    ctx.beginPath();
    ctx.arc(-hubR * 0.16, -hubR * 0.16, hubR * 0.45, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = side;
    ctx.beginPath();
    ctx.arc(0, 0, hubR * 0.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    return;
  }

  ctx.fillStyle = metal;
  ctx.beginPath();
  ctx.arc(cx, cy - lift * 1.15, hubR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = theme.ink;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  ctx.fillStyle = highlight;
  ctx.beginPath();
  ctx.arc(cx - hubR * 0.22, cy - lift * 1.15 - hubR * 0.22, hubR * 0.42, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = side;
  ctx.beginPath();
  ctx.arc(cx, cy - lift * 1.15, hubR * 0.25, 0, Math.PI * 2);
  ctx.fill();
}

export function collectPlayerItems(
  items: DepthRenderItem[],
  ctx: CanvasRenderingContext2D,
  m: BoardMetrics,
  playerVisuals: readonly PlayerVisual[],
  timeSec: number,
): void {
  const { tileSize: ts, offsetX: ox, offsetY: oy } = m;

  for (const pv of playerVisuals) {
    const palette = PLAYER_PALETTES[(pv.player.id - 1) % PLAYER_PALETTES.length];
    const cx = ox + (pv.gx + 0.5) * ts;
    const cy = oy + (pv.gy + 0.5) * ts;

    items.push({
      sortY: pv.gy,
      tie: 5,
      draw: () => {
        const bodyY = cy - ts * 0.08 - pv.hop - pv.idleBob;
        const rx = ts * 0.33 * (1 - pv.squash * 0.5);
        const ry = ts * 0.31 * (1 + pv.squash);

        ctx.fillStyle = palette.bodyShadow;
        ctx.beginPath();
        ctx.ellipse(cx, bodyY + ts * 0.06, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();

        const bodyGrad = ctx.createRadialGradient(
          cx - rx * 0.3,
          bodyY - ry * 0.35,
          rx * 0.1,
          cx,
          bodyY,
          rx * 1.15,
        );
        bodyGrad.addColorStop(0, palette.bodyHighlight);
        bodyGrad.addColorStop(0.55, palette.body);
        bodyGrad.addColorStop(1, palette.bodyShadow);
        ctx.fillStyle = bodyGrad;
        ctx.beginPath();
        ctx.ellipse(cx, bodyY, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#4a3525';
        ctx.lineWidth = 2.1;
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 255, 245, 0.36)';
        ctx.beginPath();
        ctx.ellipse(cx - rx * 0.3, bodyY - ry * 0.32, rx * 0.32, ry * 0.18, -0.45, 0, Math.PI * 2);
        ctx.fill();

        const leafWave = Math.sin(timeSec * 3.6 + pv.player.id * 1.7) * 0.12;
        drawSproutLeaves(
          ctx,
          cx,
          bodyY - ry * 0.85,
          ts,
          palette.leaf,
          palette.leafHighlight,
          leafWave,
        );
        drawSproutFace(ctx, cx, bodyY, ts, pv.player, timeSec);
      },
    });
  }
}

function drawSproutLeaves(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  ts: number,
  leafColor: string,
  highlightColor: string,
  wave: number,
): void {
  const len = ts * 0.24;
  const wid = ts * 0.11;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.62 + wave);
  ctx.fillStyle = leafColor;
  ctx.beginPath();
  ctx.ellipse(-len * 0.45, -len * 0.15, len * 0.52, wid, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = highlightColor;
  ctx.beginPath();
  ctx.ellipse(-len * 0.48, -len * 0.2, len * 0.28, wid * 0.45, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(0.58 - wave);
  ctx.fillStyle = leafColor;
  ctx.beginPath();
  ctx.ellipse(len * 0.45, -len * 0.15, len * 0.52, wid, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = highlightColor;
  ctx.beginPath();
  ctx.ellipse(len * 0.42, -len * 0.2, len * 0.28, wid * 0.45, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSproutFace(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  ts: number,
  player: Player,
  timeSec: number,
): void {
  const d = DIR_DELTA[player.facing];
  const lookX = d.x * ts * 0.08;
  const lookY = d.y * ts * 0.06;
  const eyeSpread = ts * 0.125;
  const eyeY = cy + ts * 0.01 + lookY;
  const eyeR = Math.max(2, ts * 0.056);

  const blinkCycle = (timeSec + player.id * 1.9) % 4.3;
  const blinking = blinkCycle > 4.16;

  // Cozy rosy storybook cheeks
  ctx.fillStyle = 'rgba(255, 136, 130, 0.34)';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(
      cx + side * (eyeSpread * 1.38) + lookX * 0.85,
      eyeY + ts * 0.06,
      ts * 0.055,
      ts * 0.032,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  ctx.fillStyle = '#1f1a18';
  for (const side of [-1, 1]) {
    const ex = cx + side * eyeSpread + lookX;
    if (blinking) {
      ctx.fillRect(ex - eyeR, eyeY - 1, eyeR * 2, 2);
    } else {
      ctx.beginPath();
      ctx.arc(ex, eyeY, eyeR * 1.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex - eyeR * 0.32, eyeY - eyeR * 0.34, Math.max(1.1, eyeR * 0.4), 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex + eyeR * 0.28, eyeY + eyeR * 0.26, Math.max(0.7, eyeR * 0.18), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1f1a18';
    }
  }

  ctx.strokeStyle = 'rgba(35, 22, 18, 0.65)';
  ctx.lineWidth = Math.max(1.2, ts * 0.032);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx + lookX * 0.9, eyeY + ts * 0.065, ts * 0.055, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
}
