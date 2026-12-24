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

/** Draw a 32x32 pixel-art weapon icon on the HUD canvas (no smoothing). */
export function drawWeaponIcon(
  canvas: HTMLCanvasElement,
  base: 'bow' | 'rifle' | 'revolver' | 'dagger' | 'lasso',
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, 32, 32);

  const wood = '#9a6b39';
  const woodDark = '#5e3d1e';
  const steel = '#c8c4b4';
  const steelDark = '#74736a';
  const brass = '#c49a56';
  const px = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };

  switch (base) {
    case 'bow':
      // Curved stave + taut string + nocked arrow
      px(8, 4, 3, 3, woodDark); px(6, 7, 3, 4, wood);
      px(5, 11, 2, 10, wood); px(6, 21, 3, 4, wood);
      px(8, 25, 3, 3, woodDark);
      px(10, 5, 1, 1, steel); px(10, 26, 1, 1, steel);
      px(10, 6, 1, 20, '#e6d3a8');
      px(2, 16, 22, 2, woodDark);
      px(22, 14, 4, 6, steel);
      px(26, 15, 3, 4, steelDark);
      break;
    case 'rifle':
      // Long barrel, stock and scope
      px(2, 16, 10, 5, wood); px(3, 20, 7, 3, woodDark);
      px(11, 14, 18, 3, steel); px(11, 17, 19, 2, steelDark);
      px(27, 14, 3, 5, steelDark);
      px(12, 11, 4, 3, steelDark); px(14, 10, 9, 2, steel);
      px(16, 17, 3, 6, woodDark);
      px(23, 17, 2, 3, brass);
      break;
    case 'revolver':
      // Cylinder, barrel and grip
      px(4, 19, 6, 8, wood); px(5, 20, 4, 6, woodDark);
      px(9, 13, 7, 7, steelDark); px(10, 14, 5, 5, steel);
      px(16, 13, 13, 3, steel); px(16, 16, 12, 2, steelDark);
      px(26, 13, 3, 5, steelDark);
      px(12, 11, 2, 2, brass);
      break;
    case 'dagger':
      // Blade, crossguard and handle
      px(19, 4, 3, 3, steel); px(18, 7, 4, 9, steel);
      px(17, 16, 6, 2, brass);
      px(19, 18, 2, 7, woodDark); px(18, 25, 4, 3, brass);
      break;
    case 'lasso':
      // Coiled loop with trailing rope
      px(10, 4, 12, 2, wood); px(7, 6, 3, 3, wood); px(22, 6, 3, 3, wood);
      px(5, 9, 2, 12, wood); px(25, 9, 2, 12, wood);
      px(7, 21, 3, 3, wood); px(22, 21, 3, 3, wood);
      px(10, 24, 12, 2, woodDark);
      px(16, 26, 2, 4, woodDark);
      break;
  }
}
