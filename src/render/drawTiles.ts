import { Direction, GameState, getOneWayDir } from '../engine/types.ts';
import {
  BoardMetrics,
  dirToAngle,
  DroppingBlockAnim,
  easeOutCubic,
  EditorOverlay,
  roundedRectPath,
} from './animations.ts';
import { ProceduralTextures } from './textures.ts';
import { LINK_GROUP_PALETTES, WorldTheme } from './themes.ts';

export function drawGroundLayer(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  m: BoardMetrics,
  theme: WorldTheme,
  textures: ProceduralTextures,
  timeSec: number,
): void {
  const { tileSize: ts, offsetX: ox, offsetY: oy } = m;

  ctx.save();
  roundedRectPath(ctx, ox, oy, m.boardW, m.boardH, 10);
  ctx.clip();

  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const tile = state.tiles[y * state.width + x];
      const px = ox + x * ts;
      const py = oy + y * ts;

      if (tile === 'pit') {
        ctx.fillStyle = theme.pitRim;
        ctx.fillRect(px, py, ts, ts);

        const rim = Math.max(2, ts * 0.08);
        const waterGrad = ctx.createLinearGradient(px, py, px, py + ts);
        waterGrad.addColorStop(0, theme.pitDeep);
        waterGrad.addColorStop(1, theme.pitShallow);
        ctx.fillStyle = waterGrad;
        ctx.fillRect(px + rim, py + rim * 1.4, ts - rim * 2, ts - rim * 2.1);

        ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
        ctx.fillRect(px + rim, py + rim * 1.4, ts - rim * 2, Math.max(3, ts * 0.11));

        const wave = Math.sin(timeSec * 2.1 + x * 1.3 + y * 0.9);
        const wave2 = Math.cos(timeSec * 1.6 + x * 0.8 - y * 1.4);
        ctx.fillStyle = theme.pitShimmer;
        ctx.beginPath();
        ctx.roundRect(
          px + ts * (0.2 + wave * 0.05),
          py + ts * 0.42,
          ts * 0.34,
          Math.max(2, ts * 0.06),
          2,
        );
        ctx.roundRect(
          px + ts * (0.44 + wave2 * 0.05),
          py + ts * 0.67,
          ts * 0.28,
          Math.max(2, ts * 0.055),
          2,
        );
        ctx.fill();
      } else {
        ctx.fillStyle = (x + y) % 2 === 0 ? theme.floorA : theme.floorB;
        ctx.fillRect(px, py, ts, ts);

        ctx.strokeStyle = theme.floorLine;
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, ts - 1, ts - 1);

        if (tile === 'filled_pit') {
          const pad = Math.max(2, ts * 0.07);
          ctx.fillStyle = theme.pitRim;
          ctx.fillRect(px + 1, py + 1, ts - 2, ts - 2);
          ctx.fillStyle = theme.filledTop;
          roundedRectPath(ctx, px + pad, py + pad, ts - pad * 2, ts - pad * 2, 4);
          ctx.fill();
          ctx.strokeStyle = theme.filledBorder;
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.strokeStyle = 'rgba(255,255,255,0.22)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(px + pad + 4, py + ts * 0.5);
          ctx.lineTo(px + ts - pad - 4, py + ts * 0.5);
          ctx.stroke();
        } else if (tile === 'exit') {
          drawExitStairs(ctx, px, py, ts, theme, timeSec);
        } else {
          const oneWayDir = getOneWayDir(tile);
          if (oneWayDir) {
            drawOneWayTile(ctx, px, py, ts, oneWayDir, timeSec);
          }
        }

        if (y > 0 && state.tiles[(y - 1) * state.width + x] === 'wall' && tile !== 'wall') {
          const ao = ctx.createLinearGradient(px, py, px, py + ts * 0.28);
          ao.addColorStop(0, 'rgba(0, 0, 0, 0.22)');
          ao.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = ao;
          ctx.fillRect(px, py, ts, ts * 0.28);
        }
      }
    }
  }

  if (textures.stonePattern) {
    ctx.fillStyle = textures.stonePattern;
    ctx.fillRect(ox, oy, m.boardW, m.boardH);
  }

  ctx.restore();
}

function drawExitStairs(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  ts: number,
  theme: WorldTheme,
  timeSec: number,
): void {
  const pad = ts * 0.1;
  const inner = ts - pad * 2;
  const pulse = 0.65 + 0.35 * Math.sin(timeSec * 3.2);

  const glow = ctx.createRadialGradient(
    px + ts * 0.5,
    py + ts * 0.5,
    ts * 0.1,
    px + ts * 0.5,
    py + ts * 0.5,
    ts * 0.58,
  );
  glow.addColorStop(0, theme.exitGlow);
  glow.addColorStop(1, 'rgba(255, 220, 120, 0)');
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.fillStyle = glow;
  ctx.fillRect(px - ts * 0.1, py - ts * 0.1, ts * 1.2, ts * 1.2);
  ctx.restore();

  ctx.fillStyle = theme.exitBase;
  roundedRectPath(ctx, px + pad, py + pad, inner, inner, 5);
  ctx.fill();

  const steps = 4;
  const stepH = (inner - 4) / steps;
  for (let i = 0; i < steps; i++) {
    const shade = 1 - i * 0.17;
    ctx.fillStyle = theme.exitStep;
    ctx.save();
    ctx.globalAlpha = shade;
    const sx = px + pad + 3 + i * (inner * 0.08);
    const sw = inner - 6 - i * (inner * 0.08);
    const sy = py + pad + 2 + i * stepH;
    ctx.fillRect(sx, sy, sw, Math.max(2, stepH - 2));
    ctx.restore();
  }

  ctx.strokeStyle = theme.exitStep;
  ctx.lineWidth = 2;
  roundedRectPath(ctx, px + pad, py + pad, inner, inner, 5);
  ctx.stroke();
}

function drawOneWayTile(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  ts: number,
  dir: Direction,
  timeSec: number,
): void {
  const pad = ts * 0.1;
  const cx = px + ts * 0.5;
  const cy = py + ts * 0.5;

  ctx.save();
  ctx.fillStyle = 'rgba(42, 58, 52, 0.13)';
  roundedRectPath(ctx, px + pad, py + pad, ts - pad * 2, ts - pad * 2, 6);
  ctx.fill();

  ctx.translate(cx, cy);
  ctx.rotate(dirToAngle(dir));

  const offsets = [-ts * 0.13, ts * 0.11];
  const halfH = ts * 0.21;
  const tipDx = ts * 0.13;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2.2, ts * 0.08);

  offsets.forEach((ox, idx) => {
    const pulse = 0.55 + 0.45 * Math.sin(timeSec * 3.4 - idx * 1.3);
    ctx.strokeStyle = `rgba(48, 86, 82, ${0.42 + pulse * 0.36})`;
    ctx.beginPath();
    ctx.moveTo(ox - tipDx * 0.55, -halfH);
    ctx.lineTo(ox + tipDx * 0.65, 0);
    ctx.lineTo(ox - tipDx * 0.55, halfH);
    ctx.stroke();
  });

  ctx.restore();
}

export function drawTurnstileFloorHints(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  m: BoardMetrics,
): void {
  const { tileSize: ts, offsetX: ox, offsetY: oy } = m;
  for (const t of state.turnstiles) {
    const cx = ox + (t.pivot.x + 0.5) * ts;
    const cy = oy + (t.pivot.y + 0.5) * ts;
    const linkPal =
      t.linkGroup !== undefined
        ? LINK_GROUP_PALETTES[(t.linkGroup - 1) % LINK_GROUP_PALETTES.length]
        : null;
    ctx.save();
    ctx.strokeStyle = linkPal ? linkPal.ring : 'rgba(70, 56, 40, 0.16)';
    ctx.lineWidth = Math.max(1.5, ts * (linkPal ? 0.055 : 0.04));
    ctx.setLineDash([ts * 0.14, ts * 0.14]);
    ctx.beginPath();
    ctx.arc(cx, cy, ts * 0.96, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

export function drawDroppingBlocks(
  ctx: CanvasRenderingContext2D,
  droppingBlocks: DroppingBlockAnim[],
  m: BoardMetrics,
  theme: WorldTheme,
  now: number,
): void {
  const { tileSize: ts, offsetX: ox, offsetY: oy } = m;
  for (let i = droppingBlocks.length - 1; i >= 0; i--) {
    const anim = droppingBlocks[i];
    const rawT = (now - anim.start) / anim.duration;
    if (rawT >= 1) {
      droppingBlocks.splice(i, 1);
      continue;
    }
    const t = easeOutCubic(rawT);
    const palette = theme.blocks[anim.colorIndex % theme.blocks.length];
    const sinkY = t * m.depth * 0.9;
    const scale = 1 - t * 0.08;

    ctx.save();
    ctx.globalAlpha = 1 - t * 0.65;
    for (const c of anim.cells) {
      const cx = ox + (c.x + 0.5) * ts;
      const cy = oy + (c.y + 0.5) * ts + sinkY;
      const w = ts * 0.88 * scale;
      ctx.fillStyle = palette.top;
      roundedRectPath(ctx, cx - w * 0.5, cy - w * 0.5, w, w, 5);
      ctx.fill();
    }
    ctx.restore();
  }
}

export function drawEditorOverlay(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  m: BoardMetrics,
  overlay: EditorOverlay,
): void {
  const { tileSize: ts, offsetX: ox, offsetY: oy } = m;

  if (overlay.showGridLines) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= state.width; x++) {
      ctx.beginPath();
      ctx.moveTo(ox + x * ts, oy);
      ctx.lineTo(ox + x * ts, oy + m.boardH);
      ctx.stroke();
    }
    for (let y = 0; y <= state.height; y++) {
      ctx.beginPath();
      ctx.moveTo(ox, oy + y * ts);
      ctx.lineTo(ox + m.boardW, oy + y * ts);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (overlay.dragCells && overlay.dragCells.length > 0) {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 214, 102, 0.28)';
    ctx.strokeStyle = 'rgba(255, 214, 102, 0.9)';
    ctx.lineWidth = 2;
    for (const c of overlay.dragCells) {
      ctx.fillRect(ox + c.x * ts + 2, oy + c.y * ts + 2, ts - 4, ts - 4);
      ctx.strokeRect(ox + c.x * ts + 2, oy + c.y * ts + 2, ts - 4, ts - 4);
    }
    ctx.restore();
  }

  if (overlay.hoverCell) {
    const { x, y } = overlay.hoverCell;
    if (x >= 0 && x < state.width && y >= 0 && y < state.height) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 2.5;
      roundedRectPath(ctx, ox + x * ts + 2, oy + y * ts + 2, ts - 4, ts - 4, 5);
      ctx.stroke();
      ctx.restore();
    }
  }
}
