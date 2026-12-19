// Efeito MOVIMENTO INTELIGENTE (VIP), ao estilo da referência "4- inteligent movement":
//  - tipografia cinética a ecrã inteiro: cada palavra entra a voar de uma direção própria, com rotação, aumento de escala e
//    rasto de movimento, assenta na frase (com tamanhos/ângulos variados e uma palavra de destaque maior) e sai a voar;
//  - o cenário muda por secções (de 3 em 3 frases): noite com estrelas, laranja com poeira, céu claro com nuvens;
//    o texto adapta a cor ao cenário (branco / preto / azul); riscos de velocidade acompanham as entradas.
// Determinístico (sem Math.random): pré-visualização e exportação MP4 usam este mesmo desenho.
import type { LyricLine } from '../types';
import type { Typo } from '../../shared/style';
import { wordsFor } from './wordSync';

export const SM_SECTION = 3;
export const SM_ENTER = 0.38;
export const SM_EXIT = 0.28;
export const SM_TAIL = 0.45;
export const SM_MAX_WORDS = 6;
export type SmPalette = 'night' | 'orange' | 'sky';
export const SM_PALETTES: SmPalette[] = ['night', 'orange', 'sky'];
export const SM_TEXT: Record<SmPalette, string> = { night: '#FFFFFF', orange: '#120A00', sky: '#1F4FD8' };

export interface MoveWord { text: string; start: number; end: number; hx: number; hy: number; hz: number }
export interface MoveScene { idx: number; words: MoveWord[]; start: number; end: number; palette: SmPalette; accent: number }

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const easeOut = (u: number) => 1 - Math.pow(1 - clamp01(u), 3);
/** hash determinístico em [0,1) */
export function hash01(a: number, b = 0, c = 0): number {
  const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return x - Math.floor(x);
}

export function buildMoveScenes(lines: LyricLine[]): MoveScene[] {
  const timed = lines.filter((l) => l.time >= 0 && l.text.trim());
  const raw: { words: { text: string; start: number; end: number }[] }[] = [];
  timed.forEach((l, i) => {
    let ws: { text: string; start: number; end: number }[];
    const real = wordsFor(l);
    if (real) ws = real.map((w) => ({ text: w.text, start: w.start, end: w.end }));
    else {
      const toks = l.text.split(/\s+/).filter(Boolean);
      const end = timed[i + 1]?.time ?? l.time + Math.max(1.5, toks.length * 0.4);
      const step = Math.max(0.05, (end - l.time) / Math.max(1, toks.length));
      ws = toks.map((text, k) => ({ text, start: l.time + k * step, end: l.time + (k + 1) * step }));
    }
    ws = ws.filter((w) => w.text.trim());
    if (!ws.length) return;
    const parts = Math.ceil(ws.length / SM_MAX_WORDS);
    const per = Math.ceil(ws.length / parts);
    for (let p = 0; p < parts; p++) raw.push({ words: ws.slice(p * per, (p + 1) * per) });
  });
  raw.sort((a, b) => a.words[0].start - b.words[0].start);
  return raw.map((r, idx) => {
    const words = r.words.map((w, i) => ({ ...w, hx: hash01(idx, i, 1), hy: hash01(idx, i, 2), hz: hash01(idx, i, 3) }));
    const start = words[0].start;
    const next = raw[idx + 1]?.words[0].start ?? Infinity;
    const end = Math.min(words[words.length - 1].end + SM_TAIL, next);
    let accent = -1;
    if (words.length >= 3) {
      let best = 4;
      words.forEach((w, i) => { if (w.text.length > best) { best = w.text.length; accent = i; } });
    }
    return { idx, words, start, end: Math.max(end, start + 0.4), palette: SM_PALETTES[Math.floor(idx / SM_SECTION) % 3], accent };
  });
}

/** Cena visível em `t` (a última iniciada, enquanto não terminou). */
export function moveSceneAt(scenes: MoveScene[], t: number): MoveScene | null {
  let lo = 0, hi = scenes.length - 1, f = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (scenes[m].start <= t) { f = m; lo = m + 1; } else hi = m - 1; }
  return f >= 0 && t < scenes[f].end ? scenes[f] : null;
}
/** Paleta do cenário em `t`: a da cena em curso ou, nos intervalos, a da última iniciada (sem piscar). */
export function paletteAt(scenes: MoveScene[], t: number): SmPalette {
  let p: SmPalette = 'night';
  for (const s of scenes) { if (s.start <= t) p = s.palette; else break; }
  return p;
}

export interface WordPose { alpha: number; ox: number; oy: number; scale: number; rot: number; trail: number }
/** Pose de uma palavra: entra a voar de uma direção, assenta, e sai a voar. Offsets em unidades de `span` (px). */
export function wordPose(w: MoveWord, sceneEnd: number, t: number): WordPose {
  const ang = w.hx * Math.PI * 2;
  const dx = Math.cos(ang), dy = Math.sin(ang);
  const u = clamp01((t - w.start) / SM_ENTER);
  const e = easeOut(u);
  const v = clamp01((t - (sceneEnd - SM_EXIT)) / SM_EXIT);
  const spin = (w.hz - 0.5) * 0.9;
  if (t < w.start) return { alpha: 0, ox: 0, oy: 0, scale: 1, rot: 0, trail: 0 };
  const d = (1 - e) * 0.55 + v * v * 0.6;
  return {
    alpha: Math.min(1, u * 3) * (1 - v),
    ox: dx * d, oy: dy * d,
    scale: 1 + 0.9 * (1 - e) + 0.5 * v,
    rot: spin * (1 - e) - spin * 0.5 * v,
    trail: Math.max(1 - u, v),
  };
}

export interface MoveOptions { font: string; typo: Typo; title: string; artist: string }
type Ctx = CanvasRenderingContext2D;
interface Placed { w: MoveWord; i: number; x: number; y: number; fs: number; rot: number }

/** Distribui as palavras em linhas centradas (tamanhos variados, uma palavra de destaque maior, ligeiros desvios). */
export function placeWords(ctx: Ctx, s: MoveScene, W: number, H: number, font: string, sizePct: number): Placed[] {
  const base0 = 0.17 * Math.min(W, H) * (sizePct / 100);
  const scaleOf = (i: number) => (i === s.accent ? 1.5 : 0.85 + s.words[i].hy * 0.3);
  let base = base0;
  let rows: number[][] = [];
  for (let attempt = 0; attempt < 8; attempt++) {
    rows = []; let row: number[] = []; let rw = 0;
    s.words.forEach((w, i) => {
      ctx.font = `800 ${base * scaleOf(i)}px ${font}`;
      const ww = ctx.measureText(w.text).width;
      if (row.length && rw + ww + base * 0.35 > 0.9 * W) { rows.push(row); row = []; rw = 0; }
      row.push(i); rw += ww + (row.length > 1 ? base * 0.35 : 0);
    });
    if (row.length) rows.push(row);
    const totalH = rows.reduce((a, r) => a + Math.max(...r.map((i) => base * scaleOf(i))) * 0.95, 0);
    const widest = Math.max(...rows.map((r) => r.reduce((a, i, k) => { ctx.font = `800 ${base * scaleOf(i)}px ${font}`; return a + ctx.measureText(s.words[i].text).width + (k ? base * 0.35 : 0); }, 0)));
    if (totalH <= 0.8 * H && widest <= 0.94 * W) break;
    base *= 0.88;
  }
  const heights = rows.map((r) => Math.max(...r.map((i) => base * scaleOf(i))) * 0.95);
  const totalH = heights.reduce((a, b) => a + b, 0);
  let y = H / 2 - totalH / 2;
  const out: Placed[] = [];
  rows.forEach((r, ri) => {
    const fss = r.map((i) => base * scaleOf(i));
    const ws = r.map((i, k) => { ctx.font = `800 ${fss[k]}px ${font}`; return ctx.measureText(s.words[i].text).width; });
    const gap = base * 0.35;
    const rowW = ws.reduce((a, b) => a + b, 0) + gap * (r.length - 1);
    let x = W / 2 - rowW / 2;
    r.forEach((i, k) => {
      const w = s.words[i];
      const tilt = w.hz > 0.55 ? (w.hy - 0.5) * 0.2 : 0;
      out.push({ w, i, x: x + ws[k] / 2, y: y + heights[ri] / 2 + (w.hx - 0.5) * 0.1 * base, fs: fss[k], rot: tilt });
      x += ws[k] + gap;
    });
    y += heights[ri];
  });
  return out;
}

function drawBackground(ctx: Ctx, W: number, H: number, t: number, pal: SmPalette, rush: number) {
  const span = Math.max(W, H);
  if (pal === 'night') {
    const g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, span * 0.75);
    g.addColorStop(0, '#1A2233'); g.addColorStop(1, '#03050A');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (let k = 0; k < 70; k++) {
      const x = hash01(k, 1) * W, y = ((hash01(k, 2) * H + t * (4 + hash01(k, 3) * 10)) % H);
      const a = 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(t * 1.7 + k * 2.1));
      ctx.globalAlpha = a; ctx.fillStyle = '#DDE8FF';
      const r = 0.6 + hash01(k, 4) * 1.6; ctx.fillRect(x, y, r, r);
    }
  } else if (pal === 'orange') {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#FFA51F'); g.addColorStop(1, '#F26D00');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#7A3000';
    for (let k = 0; k < 45; k++) {
      ctx.globalAlpha = 0.12 + 0.2 * hash01(k, 5);
      const x = (hash01(k, 1) * W + t * (6 + hash01(k, 3) * 14)) % W, y = hash01(k, 2) * H;
      const r = 0.8 + hash01(k, 4) * 2; ctx.fillRect(x, y, r, r);
    }
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#FFFFFF'); g.addColorStop(1, '#D3E6F8');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (let k = 0; k < 6; k++) {
      const cx = ((hash01(k, 1) * 1.4 - 0.2) * W + t * (8 + k * 3)) % (W * 1.3) - W * 0.15, cy = hash01(k, 2) * H;
      const r = span * (0.18 + hash01(k, 3) * 0.2);
      const cg = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      cg.addColorStop(0, 'rgba(255,255,255,0.9)'); cg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = 0.9; ctx.fillStyle = cg; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
  }
  ctx.globalAlpha = 1;
  // riscos de velocidade radiais enquanto há palavras a entrar/sair
  if (rush > 0.02) {
    ctx.strokeStyle = pal === 'orange' ? '#FFE0A0' : pal === 'sky' ? '#7FA8F0' : '#BFD8FF';
    ctx.lineWidth = Math.max(1, span * 0.002);
    for (let k = 0; k < 14; k++) {
      const a = hash01(k, 7) * Math.PI * 2;
      const r0 = span * (0.15 + 0.45 * hash01(k, 8)), r1 = r0 + span * (0.12 + 0.3 * rush) * (0.5 + hash01(k, 9));
      ctx.globalAlpha = rush * 0.55;
      ctx.beginPath(); ctx.moveTo(W / 2 + Math.cos(a) * r0, H / 2 + Math.sin(a) * r0); ctx.lineTo(W / 2 + Math.cos(a) * r1, H / 2 + Math.sin(a) * r1); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

/** Desenha UMA imagem do Movimento Inteligente. `t` já inclui o ajuste de sincronização. */
export function drawSmartMove(ctx: Ctx, W: number, H: number, t: number, scenes: MoveScene[], o: MoveOptions): void {
  ctx.save();
  (ctx as unknown as { letterSpacing: string }).letterSpacing = '0px';
  ctx.globalAlpha = 1;
  const span = Math.max(W, H);
  if (!scenes.length) {
    drawBackground(ctx, W, H, t, 'night', 0);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `800 ${0.1 * Math.min(W, H)}px ${o.font}`; ctx.fillText(o.title, W / 2, H / 2 - 0.04 * H, 0.9 * W);
    ctx.globalAlpha = 0.7; ctx.font = `800 ${0.05 * Math.min(W, H)}px ${o.font}`; ctx.fillText(o.artist, W / 2, H / 2 + 0.06 * H, 0.9 * W);
    ctx.restore();
    return;
  }
  const s = moveSceneAt(scenes, t);
  const pal = s ? s.palette : paletteAt(scenes, t);
  let rush = 0;
  if (s) for (const w of s.words) { const p = wordPose(w, s.end, t); rush = Math.max(rush, p.alpha > 0 || p.trail > 0 ? p.trail : 0); }
  drawBackground(ctx, W, H, t, pal, rush);
  if (s) {
    const placed = placeWords(ctx, s, W, H, o.font, o.typo.size);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = SM_TEXT[pal];
    const drift = 1 + 0.03 * clamp01((t - s.start) / Math.max(0.5, s.end - s.start));
    for (const pl of placed) {
      const draw = (tt: number, alphaMul: number) => {
        const p = wordPose(pl.w, s.end, tt);
        if (p.alpha <= 0) return;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha * alphaMul));
        ctx.translate(pl.x + p.ox * span * 0.5, pl.y + p.oy * span * 0.5);
        ctx.rotate(pl.rot + p.rot);
        const sc = p.scale * drift;
        ctx.scale(sc, sc);
        ctx.font = `800 ${pl.fs}px ${o.font}`;
        ctx.fillText(pl.w.text, 0, 0, 0.98 * W / sc);
        ctx.restore();
      };
      const pose = wordPose(pl.w, s.end, t);
      if (pose.trail > 0.05) for (let k = 4; k >= 1; k--) draw(t - k * 0.022, 0.28 / k);   // rasto de movimento
      draw(t, 1);
    }
  }
  ctx.restore();
}
