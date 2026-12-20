function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ProceduralTextures {
  readonly stonePattern: CanvasPattern | null;
  readonly woodPattern: CanvasPattern | null;
}

let cachedTextures: ProceduralTextures | null = null;

/**
 * Generates deterministic, subtle tileable offscreen textures (stone grain + wood fiber)
 * for tactile tabletop surfaces without external image files.
 */
export function getProceduralTextures(ctx: CanvasRenderingContext2D): ProceduralTextures {
  if (cachedTextures) return cachedTextures;

  // 1. Subtle stone speckle grain (64x64)
  const stoneCanvas = document.createElement('canvas');
  stoneCanvas.width = 64;
  stoneCanvas.height = 64;
  const sctx = stoneCanvas.getContext('2d');
  if (sctx) {
    const rand = mulberry32(1337);
    for (let i = 0; i < 240; i++) {
      const x = Math.floor(rand() * 64);
      const y = Math.floor(rand() * 64);
      const size = rand() > 0.78 ? 2 : 1;
      const light = rand() > 0.5;
      sctx.fillStyle = light ? 'rgba(255,255,255,0.065)' : 'rgba(0,0,0,0.065)';
      sctx.fillRect(x, y, size, size);
    }
  }

  // 2. Warm wood fiber grain (64x64)
  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = 64;
  woodCanvas.height = 64;
  const wctx = woodCanvas.getContext('2d');
  if (wctx) {
    const rand = mulberry32(9001);
    for (let y = 0; y < 64; y += 3) {
      wctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
      wctx.fillRect(0, y, 64, 1);
    }
    for (let i = 0; i < 40; i++) {
      const x = Math.floor(rand() * 64);
      const y = Math.floor(rand() * 64);
      const w = 6 + Math.floor(rand() * 14);
      wctx.fillStyle = 'rgba(0,0,0,0.045)';
      wctx.fillRect(x, y, w, 1);
    }
  }

  cachedTextures = {
    stonePattern: ctx.createPattern(stoneCanvas, 'repeat'),
    woodPattern: ctx.createPattern(woodCanvas, 'repeat'),
  };
  return cachedTextures;
}
