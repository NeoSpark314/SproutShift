import { Direction, GameState, getOneWayDir } from '../engine/types.ts';
import {
  BoardMetrics,
  ClearStarsAnim,
  dirToAngle,
  DroppingBlockAnim,
  easeOutBack,
  easeOutCubic,
  EditorOverlay,
  roundedRectPath,
} from './animations.ts';
import { ProceduralTextures } from './textures.ts';
import { LINK_GROUP_PALETTES, ThemeId, WorldTheme } from './themes.ts';

interface TrayStyle {
  outerTop: string;
  outerSide: string;
  outerRim: string;
  bevelLight: string;
  bracket: string;
  bracketHighlight: string;
}

const TRAY_STYLES: Readonly<Record<ThemeId, TrayStyle>> = {
  courtyard: {
    outerTop: '#d4a36a',
    outerSide: '#a3713e',
    outerRim: '#4a3525',
    bevelLight: 'rgba(255, 248, 224, 0.52)',
    bracket: '#f2c45a',
    bracketHighlight: '#fff0b8',
  },
  cloister: {
    outerTop: '#c2b99b',
    outerSide: '#8f866a',
    outerRim: '#3e352b',
    bevelLight: 'rgba(255, 252, 238, 0.48)',
    bracket: '#e6bd63',
    bracketHighlight: '#fff0bd',
  },
  foundry: {
    outerTop: '#c99763',
    outerSide: '#946537',
    outerRim: '#4a3222',
    bevelLight: 'rgba(255, 244, 214, 0.5)',
    bracket: '#f0bc52',
    bracketHighlight: '#ffebb0',
  },
  terrace: {
    outerTop: '#767aa6',
    outerSide: '#4d5078',
    outerRim: '#2c2740',
    bevelLight: 'rgba(240, 244, 255, 0.36)',
    bracket: '#f5cc66',
    bracketHighlight: '#fff4c4',
  },
};

/**
 * Draws the hand-drawn wooden toy-box casing framing the playable grid on the sketchbook page.
 */
export function drawDioramaTray(
  ctx: CanvasRenderingContext2D,
  m: BoardMetrics,
  theme: WorldTheme,
  textures: ProceduralTextures,
): void {
  const style = TRAY_STYLES[theme.id] ?? TRAY_STYLES.courtyard;
  const rim = Math.max(8, Math.round(m.tileSize * 0.22));
  const bx = m.offsetX - rim;
  const by = m.offsetY - m.depth - rim * 0.85;
  const bw = m.boardW + rim * 2;
  const bh = m.boardH + m.depth + rim * 1.85;
  const lip = Math.max(6, Math.round(m.depth * 0.95));

  ctx.save();

  // Soft warm paper contact shadow under the wooden toy box
  ctx.fillStyle = theme.boardShadow;
  roundedRectPath(ctx, bx - 3, by + 10, bw + 6, bh + lip + 6, 18);
  ctx.fill();

  // Extruded front-bottom wooden box lip with crisp hand-inked outline
  ctx.fillStyle = style.outerSide;
  roundedRectPath(ctx, bx, by + 4, bw, bh + lip, 16);
  ctx.fill();
  ctx.strokeStyle = style.outerRim;
  ctx.lineWidth = 2.6;
  roundedRectPath(ctx, bx, by + 4, bw, bh + lip, 16);
  ctx.stroke();

  // Top beveled wooden box rim
  ctx.fillStyle = style.outerTop;
  roundedRectPath(ctx, bx, by, bw, bh, 15);
  ctx.fill();

  if (textures.woodPattern) {
    ctx.save();
    roundedRectPath(ctx, bx, by, bw, bh, 15);
    ctx.clip();
    ctx.fillStyle = textures.woodPattern;
    ctx.fillRect(bx, by, bw, bh);
    ctx.restore();
  }

  // Warm sunlit upper lip highlight + thick hand-drawn brown-ink outline
  ctx.strokeStyle = style.bevelLight;
  ctx.lineWidth = 2;
  roundedRectPath(ctx, bx + 2.5, by + 2.5, bw - 5, bh - 5, 12.5);
  ctx.stroke();

  ctx.strokeStyle = style.outerRim;
  ctx.lineWidth = 2.6;
  roundedRectPath(ctx, bx, by, bw, bh, 15);
  ctx.stroke();

  // Four cute ink-outlined wooden/brass corner dowels
  const pinR = Math.max(3, rim * 0.28);
  const corners = [
    [bx + rim * 0.62, by + rim * 0.62],
    [bx + bw - rim * 0.62, by + rim * 0.62],
    [bx + rim * 0.62, by + bh - rim * 0.62],
    [bx + bw - rim * 0.62, by + bh - rim * 0.62],
  ];
  for (const [px, py] of corners) {
    ctx.fillStyle = style.bracket;
    ctx.beginPath();
    ctx.arc(px, py, pinR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = style.outerRim;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = style.bracketHighlight;
    ctx.beginPath();
    ctx.arc(px - pinR * 0.28, py - pinR * 0.28, pinR * 0.34, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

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
  roundedRectPath(ctx, ox, oy, m.boardW, m.boardH, 8);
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
        waterGrad.addColorStop(0.65, theme.pitShallow);
        waterGrad.addColorStop(1, theme.pitDeep);
        ctx.fillStyle = waterGrad;
        ctx.fillRect(px + rim, py + rim * 1.3, ts - rim * 2, ts - rim * 1.9);

        // Soft recessed bank shadow along northern lip
        ctx.fillStyle = 'rgba(0, 12, 18, 0.32)';
        ctx.fillRect(px + rim, py + rim * 1.3, ts - rim * 2, Math.max(3, ts * 0.12));

        // Storybook animated water caustics & gentle shimmer bars
        const wave = Math.sin(timeSec * 2.1 + x * 1.3 + y * 0.9);
        const wave2 = Math.cos(timeSec * 1.6 + x * 0.8 - y * 1.4);
        ctx.fillStyle = theme.pitShimmer;
        ctx.beginPath();
        ctx.roundRect(
          px + ts * (0.18 + wave * 0.05),
          py + ts * 0.38,
          ts * 0.36,
          Math.max(2, ts * 0.065),
          3,
        );
        ctx.roundRect(
          px + ts * (0.42 + wave2 * 0.05),
          py + ts * 0.65,
          ts * 0.3,
          Math.max(2, ts * 0.055),
          3,
        );
        ctx.fill();

        // Subtle sparkling water highlight dot
        const glint = 0.25 + 0.55 * (Math.sin(timeSec * 2.8 + x * 2.1 + y * 1.7) * 0.5 + 0.5);
        ctx.fillStyle = `rgba(255, 255, 255, ${glint * 0.45})`;
        ctx.beginPath();
        ctx.arc(px + ts * (0.68 - wave * 0.04), py + ts * 0.34, Math.max(1.2, ts * 0.032), 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Warm storybook flagstone tile with subtle inner highlight
        ctx.fillStyle = (x + y) % 2 === 0 ? theme.floorA : theme.floorB;
        ctx.fillRect(px, py, ts, ts);

        // Subtle sunlit top-left tile bevel for painterly flagstone feel
        ctx.fillStyle = 'rgba(255, 250, 238, 0.22)';
        ctx.fillRect(px + 1, py + 1, ts - 2, Math.max(1.5, ts * 0.04));

        ctx.strokeStyle = theme.floorLine;
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, ts - 1, ts - 1);

        if (tile === 'filled_pit') {
          const pad = Math.max(2, ts * 0.07);
          ctx.fillStyle = theme.pitRim;
          ctx.fillRect(px + 1, py + 1, ts - 2, ts - 2);
          ctx.fillStyle = theme.filledTop;
          roundedRectPath(ctx, px + pad, py + pad, ts - pad * 2, ts - pad * 2, 5);
          ctx.fill();
          ctx.strokeStyle = theme.filledBorder;
          ctx.lineWidth = 1.6;
          ctx.stroke();

          // Carved bridge plank grooves + wooden dowels
          ctx.strokeStyle = 'rgba(65, 42, 20, 0.22)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(px + pad + 3, py + ts * 0.36);
          ctx.lineTo(px + ts - pad - 3, py + ts * 0.36);
          ctx.moveTo(px + pad + 3, py + ts * 0.66);
          ctx.lineTo(px + ts - pad - 3, py + ts * 0.66);
          ctx.stroke();

          ctx.fillStyle = 'rgba(255, 246, 224, 0.32)';
          ctx.fillRect(px + pad + 3, py + pad + 2, ts - pad * 2 - 6, 2);
        } else if (tile === 'exit') {
          drawExitPlanter(ctx, px, py, ts, theme, timeSec);
        } else {
          const oneWayDir = getOneWayDir(tile);
          if (oneWayDir) {
            drawOneWayTile(ctx, px, py, ts, oneWayDir, timeSec);
          }
        }

        // Soft warm ambient occlusion cast southward by walls above
        if (y > 0 && state.tiles[(y - 1) * state.width + x] === 'wall' && tile !== 'wall') {
          const ao = ctx.createLinearGradient(px, py, px, py + ts * 0.32);
          ao.addColorStop(0, 'rgba(12, 14, 18, 0.28)');
          ao.addColorStop(1, 'rgba(12, 14, 18, 0)');
          ctx.fillStyle = ao;
          ctx.fillRect(px, py, ts, ts * 0.32);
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

function drawExitPlanter(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  ts: number,
  theme: WorldTheme,
  timeSec: number,
): void {
  const cx = px + ts * 0.5;
  const cy = py + ts * 0.5;
  const outerR = ts * 0.41;
  const innerR = ts * 0.285;
  const ink = '#4a3525';
  const strokeW = Math.max(1.8, ts * 0.048);
  const pulse = 0.72 + 0.28 * Math.sin(timeSec * 2.8);

  // 1. Warm sunlit halo inviting the sprout home
  const glow = ctx.createRadialGradient(cx, cy, ts * 0.08, cx, cy, ts * 0.62);
  glow.addColorStop(0, theme.exitGlow);
  glow.addColorStop(1, 'rgba(255, 224, 128, 0)');
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.fillStyle = glow;
  ctx.fillRect(px - ts * 0.14, py - ts * 0.14, ts * 1.28, ts * 1.28);
  ctx.restore();

  ctx.save();

  // 2. Soft grounded shadow beneath the terracotta rim (matches 2.5D south-facing depth)
  ctx.fillStyle = 'rgba(56, 36, 20, 0.24)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + ts * 0.06, outerR * 1.03, outerR * 0.96, 0, 0, Math.PI * 2);
  ctx.fill();

  // 3. Sculpted terracotta planter rim
  const rimGrad = ctx.createLinearGradient(cx - outerR, cy - outerR, cx + outerR, cy + outerR);
  rimGrad.addColorStop(0, '#e89062');
  rimGrad.addColorStop(0.55, '#d47044');
  rimGrad.addColorStop(1, '#b1532d');
  ctx.fillStyle = rimGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = strokeW;
  ctx.stroke();

  // Subtle sunlit highlight arc on upper-left rim
  ctx.strokeStyle = 'rgba(255, 232, 204, 0.58)';
  ctx.lineWidth = Math.max(1.4, ts * 0.042);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, outerR - strokeW * 1.15, Math.PI * 1.08, Math.PI * 1.62);
  ctx.stroke();

  // 4. Recessed dark garden soil interior
  const soilGrad = ctx.createRadialGradient(
    cx,
    cy + innerR * 0.18,
    innerR * 0.12,
    cx,
    cy,
    innerR,
  );
  soilGrad.addColorStop(0, '#6c4930');
  soilGrad.addColorStop(0.7, '#4d321f');
  soilGrad.addColorStop(1, '#362113');
  ctx.fillStyle = soilGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.fill();

  // Inner northern lip shadow for true top-down recess depth
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.clip();
  ctx.strokeStyle = 'rgba(24, 13, 6, 0.42)';
  ctx.lineWidth = Math.max(2.2, ts * 0.075);
  ctx.beginPath();
  ctx.arc(cx, cy + ts * 0.055, innerR, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();

  // Tiny warm soil texture crumbs
  ctx.fillStyle = 'rgba(138, 96, 62, 0.55)';
  const specks: readonly [number, number, number][] = [
    [-0.14, 0.1, 0.03],
    [0.13, 0.13, 0.026],
    [-0.08, -0.14, 0.024],
    [0.14, -0.09, 0.028],
    [0.02, 0.18, 0.024],
  ];
  for (const [dx, dy, r] of specks) {
    ctx.beginPath();
    ctx.arc(cx + ts * dx, cy + ts * dy, Math.max(1, ts * r), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Hand-inked inner rim edge
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(1.3, ts * 0.035);
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.stroke();

  // 5. Cozy golden-green sprout emblem nestled in the soil
  const bob = Math.sin(timeSec * 3.1) * ts * 0.014;
  const leafScale = 0.96 + 0.05 * Math.sin(timeSec * 3.1);
  ctx.save();
  ctx.translate(cx, cy + ts * 0.015 + bob);
  ctx.scale(leafScale, leafScale);

  // Soft golden bed glow under the leaves
  const emblemGlow = ctx.createRadialGradient(0, 0, 1, 0, 0, innerR * 0.72);
  emblemGlow.addColorStop(0, 'rgba(255, 232, 138, 0.46)');
  emblemGlow.addColorStop(1, 'rgba(255, 232, 138, 0)');
  ctx.fillStyle = emblemGlow;
  ctx.beginPath();
  ctx.arc(0, 0, innerR * 0.72, 0, Math.PI * 2);
  ctx.fill();

  const leafRx = ts * 0.105;
  const leafRy = ts * 0.058;
  const leafStroke = Math.max(1.2, ts * 0.032);

  // Left leaf
  ctx.save();
  ctx.translate(-ts * 0.072, -ts * 0.015);
  ctx.rotate(-0.52);
  ctx.fillStyle = '#8ad662';
  ctx.strokeStyle = ink;
  ctx.lineWidth = leafStroke;
  ctx.beginPath();
  ctx.ellipse(0, 0, leafRx, leafRy, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Right leaf
  ctx.save();
  ctx.translate(ts * 0.072, -ts * 0.015);
  ctx.rotate(0.52);
  ctx.fillStyle = '#a8e474';
  ctx.strokeStyle = ink;
  ctx.lineWidth = leafStroke;
  ctx.beginPath();
  ctx.ellipse(0, 0, leafRx, leafRy, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Tiny center bud dot
  ctx.fillStyle = '#ffe484';
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(1, ts * 0.026);
  ctx.beginPath();
  ctx.arc(0, ts * 0.03, Math.max(2, ts * 0.042), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 6. Gentle sunlit sparkles drifting around the rim
  for (let i = 0; i < 3; i++) {
    const angle = timeSec * 0.75 + i * ((Math.PI * 2) / 3);
    const sparkR = outerR * 0.86;
    const sx = cx + Math.cos(angle) * sparkR;
    const sy = cy + Math.sin(angle) * sparkR;
    const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(timeSec * 3.8 + i * 2.1));
    ctx.fillStyle = `rgba(255, 240, 168, ${twinkle * 0.88})`;
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(1.2, ts * 0.032) * (0.75 + 0.3 * twinkle), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawOneWayTile(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  ts: number,
  dir: Direction,
  timeSec: number,
): void {
  const pad = ts * 0.09;
  const cx = px + ts * 0.5;
  const cy = py + ts * 0.5;

  ctx.save();
  // Carved recessed jade-tinted stone socket
  ctx.fillStyle = 'rgba(26, 62, 58, 0.16)';
  roundedRectPath(ctx, px + pad, py + pad, ts - pad * 2, ts - pad * 2, 7);
  ctx.fill();

  ctx.strokeStyle = 'rgba(38, 118, 102, 0.34)';
  ctx.lineWidth = 1.4;
  roundedRectPath(ctx, px + pad, py + pad, ts - pad * 2, ts - pad * 2, 7);
  ctx.stroke();

  ctx.translate(cx, cy);
  ctx.rotate(dirToAngle(dir));

  const offsets = [-ts * 0.13, ts * 0.11];
  const halfH = ts * 0.21;
  const tipDx = ts * 0.13;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2.4, ts * 0.085);

  offsets.forEach((ox, idx) => {
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 3.6 - idx * 1.4);
    ctx.strokeStyle = `rgba(34, 134, 114, ${0.5 + pulse * 0.42})`;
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
    ctx.strokeStyle = linkPal ? linkPal.ring : 'rgba(70, 56, 40, 0.18)';
    ctx.lineWidth = Math.max(1.6, ts * (linkPal ? 0.058 : 0.04));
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

function traceStarPath(ctx: CanvasRenderingContext2D, outerR: number, innerR: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = -Math.PI * 0.5 + (i * Math.PI) / 5;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/**
 * Non-blocking Cut-the-Rope-style 1-3 golden star celebration burst on level clear.
 */
export function drawClearStarsBurst(
  ctx: CanvasRenderingContext2D,
  anim: ClearStarsAnim,
  m: BoardMetrics,
  now: number,
): boolean {
  const rawT = (now - anim.start) / anim.duration;
  if (rawT >= 1) return false;

  const cx = m.offsetX + m.boardW * 0.5;
  const baseCy = m.offsetY + m.boardH * 0.44;
  const starR = Math.max(20, Math.min(36, m.tileSize * 0.54));
  const spacing = starR * 2.15;
  const fadeOut = rawT > 0.78 ? 1 - (rawT - 0.78) / 0.22 : 1;

  for (let i = 0; i < 3; i++) {
    const delay = i * 0.1;
    const localT = Math.max(0, Math.min(1, (rawT - delay) / 0.34));
    if (localT <= 0) continue;

    const earned = i < anim.stars;
    const scale = easeOutBack(localT) * (i === 1 ? 1.16 : 1);
    const arcY = i === 1 ? -starR * 0.32 : 0;
    const floatY = -easeOutCubic(Math.min(1, rawT)) * starR * 0.42;
    const sx = cx + (i - 1) * spacing;
    const sy = baseCy + arcY + floatY;

    ctx.save();
    ctx.globalAlpha = fadeOut;
    ctx.translate(sx, sy);
    ctx.scale(scale, scale);

    if (earned) {
      // Warm golden halo
      const halo = ctx.createRadialGradient(0, 0, starR * 0.2, 0, 0, starR * 1.55);
      halo.addColorStop(0, 'rgba(255, 224, 110, 0.58)');
      halo.addColorStop(1, 'rgba(255, 200, 60, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, starR * 1.55, 0, Math.PI * 2);
      ctx.fill();

      // Drop shadow
      ctx.save();
      ctx.translate(0, 4);
      ctx.fillStyle = 'rgba(42, 22, 4, 0.45)';
      traceStarPath(ctx, starR, starR * 0.46);
      ctx.fill();
      ctx.restore();

      // Golden body gradient
      const fill = ctx.createLinearGradient(0, -starR, 0, starR);
      fill.addColorStop(0, '#fff3a8');
      fill.addColorStop(0.45, '#ffd046');
      fill.addColorStop(1, '#e08f19');
      ctx.fillStyle = fill;
      traceStarPath(ctx, starR, starR * 0.46);
      ctx.fill();

      ctx.strokeStyle = '#99580c';
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Glossy upper highlight
      ctx.fillStyle = 'rgba(255, 255, 240, 0.55)';
      ctx.beginPath();
      ctx.ellipse(-starR * 0.14, -starR * 0.24, starR * 0.24, starR * 0.14, -0.4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(24, 18, 14, 0.48)';
      traceStarPath(ctx, starR * 0.88, starR * 0.4);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 240, 210, 0.34)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.restore();
  }

  return true;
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
