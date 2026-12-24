/**
 * Procedural low-resolution bitmap textures for the western UI.
 * Drawn pixel-by-pixel on tiny canvases and exposed as CSS variables,
 * matching the game's NearestFilter canvas signs and dithered retro shader.
 */

export function installBitmapTextures(): void {
  const root = document.documentElement.style;
  root.setProperty('--tex-wood', `url("${makeWood()}")`);
  root.setProperty('--tex-parchment', `url("${makeParchment()}")`);
  root.setProperty('--tex-leather', `url("${makeLeather()}")`);
  root.setProperty('--tex-dither', `url("${makeDither()}")`);
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

/** 32x32 dark weathered plank tiles with grain and seams. */
function makeWood(): string {
  const [c, ctx] = canvas(32, 32);
  const r = rng(1887);
  const base = [48, 31, 20];
  for (let y = 0; y < 32; y++) {
    const plank = Math.floor(y / 8);
    const seam = y % 8 === 7;
    const shade = plank % 2 === 0 ? 0 : -4;
    for (let x = 0; x < 32; x++) {
      const grain = Math.sin((x + plank * 11) * 0.35 + y * 0.12) * 3;
      const speck = (r() - 0.5) * 9;
      let k = shade + grain + speck;
      if (seam) k -= 16;
      const cr = clamp(base[0] + k);
      const cg = clamp(base[1] + k * 0.72);
      const cb = clamp(base[2] + k * 0.5);
      ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  // Nail heads at plank ends
  ctx.fillStyle = '#1a1009';
  for (const y of [3, 11, 19, 27]) {
    ctx.fillRect(3, y, 2, 2);
    ctx.fillRect(27, y, 2, 2);
  }
  return c.toDataURL('image/png');
}

/** 32x32 aged wanted-poster parchment with fibers and foxing. */
function makeParchment(): string {
  const [c, ctx] = canvas(32, 32);
  const r = rng(7421);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const n = (r() - 0.5) * 16;
      const fiber = (y % 5 === 0 ? -4 : 0) + Math.sin(x * 0.4 + y * 0.2) * 2;
      const stain = r() < 0.035 ? -18 : 0;
      const cr = clamp(226 + n + fiber + stain);
      const cg = clamp(207 + n * 0.9 + fiber + stain);
      const cb = clamp(165 + n * 0.75 + fiber * 0.8 + stain);
      ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return c.toDataURL('image/png');
}

/** 24x24 tooled dark leather for HUD plaques. */
function makeLeather(): string {
  const [c, ctx] = canvas(24, 24);
  const r = rng(3319);
  for (let y = 0; y < 24; y++) {
    for (let x = 0; x < 24; x++) {
      const dither = ((x + y) % 2 === 0 ? 3 : -3);
      const n = (r() - 0.5) * 12 + dither;
      ctx.fillStyle = `rgb(${clamp(40 + n)},${clamp(27 + n * 0.75)},${clamp(17 + n * 0.55)})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return c.toDataURL('image/png');
}

/** 4x4 ordered Bayer dither tile (transparent / faint ink), echoing the shader. */
function makeDither(): string {
  const [c, ctx] = canvas(4, 4);
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  for (let i = 0; i < 16; i++) {
    const x = i % 4;
    const y = Math.floor(i / 4);
    ctx.fillStyle = bayer[i] >= 8 ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0)';
    ctx.fillRect(x, y, 1, 1);
  }
  return c.toDataURL('image/png');
}

function clamp(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}
