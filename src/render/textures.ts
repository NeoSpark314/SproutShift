export interface ProceduralTextures {
  paperPattern: CanvasPattern | null;
  woodPattern: CanvasPattern | null;
  stonePattern: CanvasPattern | null;
}

let cached: ProceduralTextures | null = null;

/**
 * Generates tiny offscreen watercolor-paper tooth & colored-pencil hatch patterns
 * so the 2.5D canvas board blends seamlessly onto the hand-drawn sketchbook pages.
 */
export function getProceduralTextures(ctx: CanvasRenderingContext2D): ProceduralTextures {
  if (cached) return cached;

  // 1. Warm watercolor paper tooth (subtle organic fiber speckles & gentle paper grain)
  const paperCanvas = document.createElement('canvas');
  paperCanvas.width = 96;
  paperCanvas.height = 96;
  const pCtx = paperCanvas.getContext('2d');
  if (pCtx) {
    let seed = 4219;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 320; i++) {
      const x = rand() * 96;
      const y = rand() * 96;
      const r = 0.6 + rand() * 1.6;
      const warm = rand() > 0.48;
      pCtx.fillStyle = warm ? 'rgba(255, 250, 236, 0.08)' : 'rgba(94, 68, 42, 0.045)';
      pCtx.beginPath();
      pCtx.arc(x, y, r, 0, Math.PI * 2);
      pCtx.fill();
    }
    // Delicate diagonal colored-pencil paper grain strokes
    pCtx.strokeStyle = 'rgba(110, 82, 54, 0.032)';
    pCtx.lineWidth = 1;
    for (let i = 0; i < 24; i++) {
      const x = rand() * 96;
      const y = rand() * 96;
      pCtx.beginPath();
      pCtx.moveTo(x, y);
      pCtx.lineTo(x + 6 + rand() * 10, y + (rand() - 0.5) * 4);
      pCtx.stroke();
    }
  }

  // 2. Soft colored-pencil / gouache wood grain streaks
  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = 64;
  woodCanvas.height = 64;
  const wCtx = woodCanvas.getContext('2d');
  if (wCtx) {
    wCtx.strokeStyle = 'rgba(74, 48, 26, 0.08)';
    wCtx.lineWidth = 1.4;
    for (let y = 4; y < 64; y += 8) {
      wCtx.beginPath();
      wCtx.moveTo(0, y);
      wCtx.bezierCurveTo(20, y - 1.8, 44, y + 1.8, 64, y);
      wCtx.stroke();
    }
    wCtx.strokeStyle = 'rgba(255, 248, 228, 0.08)';
    wCtx.lineWidth = 1;
    for (let y = 8; y < 64; y += 16) {
      wCtx.beginPath();
      wCtx.moveTo(0, y);
      wCtx.bezierCurveTo(24, y + 1.4, 42, y - 1.4, 64, y);
      wCtx.stroke();
    }
  }

  const paperPattern = ctx.createPattern(paperCanvas, 'repeat');
  cached = {
    paperPattern,
    stonePattern: paperPattern,
    woodPattern: ctx.createPattern(woodCanvas, 'repeat'),
  };
  return cached;
}
