export const DEFAULT_PALETTE = ['#d9001c', '#8c0010', '#ff3552', '#3a4fb5'];

const toHex = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');

export function shade(hex: string, factor: number): string {
  const n = parseInt(hex.slice(1), 16);
  return toHex(((n >> 16) & 255) * factor, ((n >> 8) & 255) * factor, (n & 255) * factor);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não foi possível ler a capa.'));
    img.src = src;
  });
}

/** Cores dominantes (até 4) da capa, privilegiando cores vivas e evitando quase-preto/quase-branco. */
export async function extractPalette(src: string): Promise<string[]> {
  const img = await loadImage(src);
  const S = 64;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return DEFAULT_PALETTE;
  ctx.drawImage(img, 0, 0, S, S);
  const { data } = ctx.getImageData(0, 0, S, S);

  const buckets = new Map<number, { r: number; g: number; b: number; n: number }>();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const e = buckets.get(key);
    if (e) { e.r += r; e.g += g; e.b += b; e.n++; }
    else buckets.set(key, { r, g, b, n: 1 });
  }

  const scored = [...buckets.values()].map((e) => {
    const r = e.r / e.n, g = e.g / e.n, b = e.b / e.n;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const lum = (max + min) / 510;
    const sat = max === 0 ? 0 : (max - min) / max;
    const lumW = lum < 0.1 || lum > 0.93 ? 0.25 : 1;
    return { r, g, b, score: e.n * (0.3 + sat) * lumW };
  }).sort((a, b) => b.score - a.score);

  const picked: { r: number; g: number; b: number }[] = [];
  for (const c of scored) {
    if (picked.every((p) => Math.hypot(p.r - c.r, p.g - c.g, p.b - c.b) > 70)) picked.push(c);
    if (picked.length === 4) break;
  }
  if (!picked.length) return DEFAULT_PALETTE;

  const hexes = picked.map((c) => toHex(c.r, c.g, c.b));
  const factors = [0.55, 1.25, 0.8];
  let i = 0;
  while (hexes.length < 4) hexes.push(shade(hexes[0], factors[i++ % factors.length]));
  return hexes;
}
