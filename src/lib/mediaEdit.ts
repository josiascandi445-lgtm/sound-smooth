// Efeito MEDIA EDIT (VIP), ao estilo da referência "5- media edit": a letra aparece palavra a palavra como um
// "comentário" num cartão claro de secção de comentários, por cima de um fundo desfocado de tom avermelhado.
//  - o cartão sobe do fundo, com cantos redondos e rebordo rosado; em cada palavra dá um ligeiro "pulo";
//  - linha de cabeçalho: avatar (capa da música) + nome do artista + a palavra atual em letras grandes + "agora · Responder";
//  - por baixo, comentários-esqueleto genéricos (barras cinzentas, sem texto, sem nomes) a dar a sensação de lista.
// Não usa marcas, logótipos nem comentários de pessoas reais: o único texto é o da própria letra e o nome do artista.
// Determinístico: pré-visualização e exportação MP4 usam este mesmo desenho.
import type { LyricLine } from '../types';
import type { Typo } from '../../shared/style';
import { wordsFor } from './wordSync';

export const ME_HOLD = 0.8;
export const ME_POP = 0.14;

export interface MediaWord { text: string; start: number; end: number; line: number; lines: number }

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export function hash01(a: number, b = 0): number { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); }

/** Lista de palavras cronológica (uma "publicação" por palavra). */
export function buildMediaWords(lines: LyricLine[]): MediaWord[] {
  const timed = lines.filter((l) => l.time >= 0 && l.text.trim());
  const out: MediaWord[] = [];
  timed.forEach((l, li) => {
    const real = wordsFor(l);
    let ws: { text: string; start: number; end: number }[];
    if (real) ws = real.map((w) => ({ text: w.text, start: w.start, end: w.end }));
    else {
      const toks = l.text.split(/\s+/).filter(Boolean);
      const end = timed[li + 1]?.time ?? l.time + Math.max(1.5, toks.length * 0.4);
      const step = Math.max(0.05, (end - l.time) / Math.max(1, toks.length));
      ws = toks.map((text, k) => ({ text, start: l.time + k * step, end: l.time + (k + 1) * step }));
    }
    for (const w of ws) if (w.text.trim()) out.push({ ...w, line: li, lines: timed.length });
  });
  return out.sort((a, b) => a.start - b.start);
}

/** Palavra visível em `t`: a última iniciada, até ao início da seguinte (no máximo `ME_HOLD` depois de acabar). */
export function mediaWordAt(words: MediaWord[], t: number): { word: MediaWord; index: number } | null {
  let lo = 0, hi = words.length - 1, f = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (words[m].start <= t) { f = m; lo = m + 1; } else hi = m - 1; }
  if (f < 0) return null;
  const w = words[f];
  return t < w.end + ME_HOLD ? { word: w, index: f } : null;
}

/** Escala do "pulo" de uma palavra recém-chegada (1 em repouso). */
export function popScale(t: number, start: number): number {
  const u = clamp01((t - start) / ME_POP);
  return 1 + 0.035 * Math.pow(1 - u, 2);
}

export interface MediaOptions { font: string; typo: Typo; title: string; artist: string; cover?: CanvasImageSource | null }
type Ctx = CanvasRenderingContext2D;

const blurCache = new WeakMap<object, HTMLCanvasElement>();
/** Versão minúscula da capa (24×24) para ampliar com suavização = fundo desfocado, sem depender de ctx.filter. */
function blurred(img: CanvasImageSource): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const key = img as unknown as object;
  const hit = blurCache.get(key);
  if (hit) return hit;
  try {
    const c = document.createElement('canvas');
    c.width = 24; c.height = 24;
    const g = c.getContext('2d');
    if (!g) return null;
    const el = img as unknown as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number };
    const iw = el.naturalWidth || el.width || 0, ih = el.naturalHeight || el.height || 0;
    if (!iw || !ih) return null;
    const side = Math.min(iw, ih);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(img, (iw - side) / 2, (ih - side) / 2, side, side, 0, 0, 24, 24);
    blurCache.set(key, c);
    return c;
  } catch { return null; }
}

function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawBackground(ctx: Ctx, W: number, H: number, t: number, cover: CanvasImageSource | null | undefined) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#2B0408'); g.addColorStop(1, '#4A0F16');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const bl = cover ? blurred(cover) : null;
  if (bl) {
    ctx.imageSmoothingEnabled = true;
    const z = 1.25 + 0.04 * Math.sin(t * 0.5), s = Math.max(W, H) * z;
    ctx.globalAlpha = 0.85;
    ctx.drawImage(bl, W / 2 - s / 2, H / 2 - s / 2, s, s);
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = 'rgba(70,4,12,0.62)'; ctx.fillRect(0, 0, W, H);
  const v = ctx.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, Math.max(W, H) * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
}

function skeletonRow(ctx: Ctx, x: number, y: number, u: number, seed: number, alpha: number) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#D9D6D8';
  ctx.beginPath(); ctx.arc(x + 30 * u, y + 30 * u, 28 * u, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#E4E2E4';
  rr(ctx, x + 78 * u, y + 6 * u, (90 + hash01(seed, 1) * 70) * u, 16 * u, 8 * u); ctx.fill();
  ctx.fillStyle = '#D9D6D8';
  rr(ctx, x + 78 * u, y + 36 * u, (240 + hash01(seed, 2) * 150) * u, 22 * u, 11 * u); ctx.fill();
  ctx.fillStyle = '#E4E2E4';
  rr(ctx, x + 78 * u, y + 70 * u, (70 + hash01(seed, 3) * 40) * u, 14 * u, 7 * u); ctx.fill();
  ctx.globalAlpha = 1;
}

/** Desenha UMA imagem do Media Edit. `t` já inclui o ajuste de sincronização. */
export function drawMediaEdit(ctx: Ctx, W: number, H: number, t: number, words: MediaWord[], o: MediaOptions): void {
  ctx.save();
  (ctx as unknown as { letterSpacing: string }).letterSpacing = '0px';
  ctx.globalAlpha = 1;
  drawBackground(ctx, W, H, t, o.cover);

  const cw = Math.min(W, H * 0.62);            // largura do cartão (em paisagem fica estreito e centrado)
  const cx = (W - cw) / 2;
  const u = cw / 720;
  const hit = mediaWordAt(words, t);
  const sc = hit ? popScale(t, hit.word.start) : 1;
  const top = H * 0.22 + (sc - 1) * -120 * u;
  const sheetH = H - top + 40 * u;

  ctx.save();
  // pulo: ampliação suave a partir do centro do cartão
  ctx.translate(W / 2, top + sheetH * 0.3); ctx.scale(sc, sc); ctx.translate(-W / 2, -(top + sheetH * 0.3));
  // sombra rosada
  ctx.shadowColor = 'rgba(255,150,160,0.55)'; ctx.shadowBlur = 40 * u;
  ctx.fillStyle = '#FFFFFF'; rr(ctx, cx, top, cw, sheetH, 34 * u); ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0;
  // rebordo rosado nas laterais
  const eg = ctx.createLinearGradient(cx, 0, cx + cw, 0);
  eg.addColorStop(0, 'rgba(236,170,176,0.75)'); eg.addColorStop(0.2, 'rgba(255,255,255,0)'); eg.addColorStop(0.8, 'rgba(255,255,255,0)'); eg.addColorStop(1, 'rgba(236,170,176,0.75)');
  ctx.fillStyle = eg; rr(ctx, cx, top, cw, sheetH, 34 * u); ctx.fill();
  ctx.save(); rr(ctx, cx, top, cw, sheetH, 34 * u); ctx.clip();

  const px = cx + 36 * u;
  // contador de linhas (dado real: linha atual / total)
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'right'; ctx.fillStyle = '#2A2A2A';
  ctx.font = `800 ${34 * u}px ${o.font}`;
  if (hit) ctx.fillText(`${hit.word.line + 1}/${hit.word.lines}`, cx + cw - 36 * u, top + 62 * u);

  // linha do "comentário": avatar + nome + palavra
  const ay = top + 120 * u;
  const ar = 38 * u;
  ctx.save();
  ctx.beginPath(); ctx.arc(px + ar, ay + ar, ar, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#EDEBEE'; ctx.fillRect(px, ay, ar * 2, ar * 2);
  if (o.cover) { try { ctx.drawImage(o.cover, 0, 0, (o.cover as { naturalWidth?: number }).naturalWidth || (o.cover as { width: number }).width, (o.cover as { naturalHeight?: number }).naturalHeight || (o.cover as { height: number }).height, px, ay, ar * 2, ar * 2); } catch { /* sem capa */ } }
  ctx.restore();
  ctx.strokeStyle = '#E2E0E3'; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.arc(px + ar, ay + ar, ar, 0, Math.PI * 2); ctx.stroke();

  const tx = px + ar * 2 + 26 * u;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#7C7A80'; ctx.font = `800 ${29 * u}px ${o.font}`;
  ctx.fillText(o.artist || o.title || ' ', tx, ay + 22 * u, cw - (tx - cx) - 40 * u);
  ctx.fillStyle = '#0B0B0B';
  const fs = 88 * u * (o.typo.size / 100);
  ctx.font = `800 ${fs}px ${o.font}`;
  if (hit) ctx.fillText(hit.word.text, tx, ay + 22 * u + fs * 1.15, cw - (tx - cx) - 40 * u);
  ctx.fillStyle = '#8A888E'; ctx.font = `400 ${28 * u}px ${o.font}`;
  const my = ay + 22 * u + fs * 1.1 + 60 * u;
  ctx.fillText('agora', tx, my);
  ctx.fillText('Responder', tx + 130 * u, my);

  // comentários-esqueleto (genéricos, sem texto)
  const sk = my + 70 * u;
  skeletonRow(ctx, px, sk, u, hit ? hit.index % 7 : 0, 0.95);
  skeletonRow(ctx, px, sk + 150 * u, u, (hit ? hit.index : 0) % 5 + 9, 0.8);
  skeletonRow(ctx, px, sk + 300 * u, u, (hit ? hit.index : 0) % 3 + 20, 0.6);
  ctx.restore();
  ctx.restore();
  ctx.restore();
}
