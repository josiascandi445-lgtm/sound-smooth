// Efeito FUNDO INTELIGENTE (VIP), ao estilo da referência "3- background inteligent":
//  - painel 16:9 ao centro; cada frase é uma cena com texto centrado em sans geométrica a negrito, MAIÚSCULAS;
//  - o fundo muda de forma inteligente: preto com texto branco nas frases normais e "papel" claro com texto preto
//    nos momentos de destaque (palavras sozinhas e, no mínimo, uma vez de 4 em 4 cenas), sempre com corte seco;
//  - as palavras vão-se juntando à mesma cena (o texto reorganiza-se); nas cenas claras com várias palavras desenha-se,
//    por trás do texto, o contorno gigante da palavra-chave, a "escrever-se" da esquerda para a direita;
//  - o papel tem uma ligeira cintilação (grão) determinística.
// Determinístico: pré-visualização e exportação MP4 usam este mesmo desenho.
import type { LyricLine } from '../types';
import type { Typo } from '../../shared/style';
import { wordsFor } from './wordSync';
import { panelRect } from './editStar';

export const SB_PAPER = '#E3E5E0';
export const SB_INK = '#0B0B0B';
export const SB_TAIL = 0.3;
const WORD_FADE = 0.07;
const OUTLINE_DRAW = 0.45;

export interface SmartWord { text: string; start: number; end: number }
export interface SmartScene {
  idx: number; words: SmartWord[]; start: number; end: number;
  light: boolean; /** palavra-chave cujo contorno se desenha (só em cenas claras com ≥2 palavras) */ keyword: string | null;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const clean = (s: string) => s.replace(/[.,;:!?"“”()]+/g, '').toUpperCase();

export function buildSmartScenes(lines: LyricLine[]): SmartScene[] {
  const timed = lines.filter((l) => l.time >= 0 && l.text.trim());
  const raw: { words: SmartWord[]; start: number; end: number }[] = [];
  timed.forEach((l, i) => {
    let ws: SmartWord[];
    const real = wordsFor(l);
    if (real) ws = real.map((w) => ({ text: w.text, start: w.start, end: w.end }));
    else {
      const toks = l.text.split(/\s+/).filter(Boolean);
      const end = timed[i + 1]?.time ?? l.time + Math.max(1.5, toks.length * 0.4);
      const step = Math.max(0.05, (end - l.time) / Math.max(1, toks.length));
      ws = toks.map((text, k) => ({ text, start: l.time + k * step, end: l.time + (k + 1) * step }));
    }
    ws = ws.map((w) => ({ ...w, text: clean(w.text) })).filter((w) => w.text);
    if (!ws.length) return;
    raw.push({ words: ws, start: ws[0].start, end: ws[ws.length - 1].end });
  });
  raw.sort((a, b) => a.start - b.start);
  let sinceLight = 0;
  return raw.map((r, idx) => {
    const n = r.words.length;
    const light = n === 1 || (sinceLight >= 3 && n <= 3);
    sinceLight = light ? 0 : sinceLight + 1;
    const next = raw[idx + 1]?.start ?? Infinity;
    const end = Math.min(r.end + SB_TAIL, next);
    let keyword: string | null = null;
    if (light && n >= 2) keyword = r.words.reduce((a, w) => (w.text.length > a.length ? w.text : a), '');
    return { idx, words: r.words, start: r.start, end, light, keyword };
  });
}

export function smartSceneAt(scenes: SmartScene[], t: number): SmartScene | null {
  let lo = 0, hi = scenes.length - 1, f = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (scenes[m].start <= t) { f = m; lo = m + 1; } else hi = m - 1; }
  if (f < 0) return null;
  return t < scenes[f].end ? scenes[f] : null;
}

/** Cintilação do papel (−1..1), determinística, muda a 24 imagens/s. */
export function paperFlicker(t: number): number {
  const n = Math.floor(t * 24);
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

export function paperColor(t: number): string {
  const d = Math.round(paperFlicker(t) * 9);
  const c = (v: number) => Math.max(0, Math.min(255, v + d));
  return `rgb(${c(0xE3)},${c(0xE5)},${c(0xE0)})`;
}

export interface SmartOptions { font: string; typo: Typo; title: string; artist: string }
type Ctx = CanvasRenderingContext2D;

/** Divide as palavras visíveis em linhas centradas: uma linha se couber, senão empilha. */
export function layoutWords(words: string[], measure: (s: string) => number, maxW: number): string[] {
  const one = words.join(' ');
  if (measure(one) <= maxW || words.length <= 1) return [one];
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && measure(next) > maxW * 0.62) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawText(ctx: Ctx, W: number, p: { x: number; y: number; w: number; h: number }, s: SmartScene, t: number, o: SmartOptions) {
  const vis = s.words.filter((w) => t >= w.start);
  if (!vis.length) return;
  const last = vis[vis.length - 1];
  const a = clamp01((t - last.start) / WORD_FADE);
  let fs = 0.15 * p.h * (o.typo.size / 100);
  ctx.font = `800 ${fs}px ${o.font}`;
  const measure = (x: string) => ctx.measureText(x).width;
  const texts = vis.map((w) => w.text);
  let lines = layoutWords(texts, measure, 0.86 * W);
  const widest = Math.max(...lines.map(measure));
  if (widest > 0.86 * W) { fs *= (0.86 * W) / widest; ctx.font = `800 ${fs}px ${o.font}`; lines = layoutWords(texts, measure, 0.86 * W); }
  const pitch = fs * 0.95 * (o.typo.lineHeight / 120);
  const cy = p.y + p.h / 2;
  const y0 = cy - ((lines.length - 1) * pitch) / 2;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = s.light ? SB_INK : '#FFFFFF';
  // a última palavra entra com um fade curtíssimo: só a linha que a contém é desvanecida
  lines.forEach((ln, i) => {
    const lastLine = i === lines.length - 1;
    ctx.globalAlpha = lastLine ? 0.35 + 0.65 * a : 1;
    ctx.fillText(ln, p.x + p.w / 2, y0 + i * pitch, 0.95 * W);
  });
  ctx.globalAlpha = 1;
}

function drawKeywordOutline(ctx: Ctx, W: number, p: { x: number; y: number; w: number; h: number }, s: SmartScene, t: number, o: SmartOptions) {
  if (!s.keyword) return;
  const k = clamp01((t - s.start) / OUTLINE_DRAW);
  if (k <= 0) return;
  let fs = 0.62 * p.h;
  ctx.font = `800 ${fs}px ${o.font}`;
  const w = ctx.measureText(s.keyword).width;
  if (w > 0.84 * W) { fs *= (0.84 * W) / w; ctx.font = `800 ${fs}px ${o.font}`; }
  const tw = ctx.measureText(s.keyword).width;
  ctx.save();
  ctx.beginPath(); ctx.rect(p.x + (W - tw) / 2 - 4, p.y, tw * k + 8, p.h); ctx.clip();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(1.5, 0.006 * p.h); ctx.lineJoin = 'round';
  ctx.strokeStyle = SB_INK; ctx.globalAlpha = 0.9;
  ctx.strokeText(s.keyword, p.x + p.w / 2, p.y + p.h / 2 + 0.02 * p.h, 0.9 * W);
  ctx.restore();
}

/** Desenha UMA imagem do Fundo Inteligente. `t` já inclui o ajuste de sincronização. */
export function drawSmartBg(ctx: Ctx, W: number, H: number, t: number, scenes: SmartScene[], o: SmartOptions): void {
  ctx.save();
  (ctx as unknown as { letterSpacing: string }).letterSpacing = '0px';
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  const p = panelRect(W, H);
  if (!scenes.length) {
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `800 ${0.12 * p.h}px ${o.font}`; ctx.fillText(o.title.toUpperCase(), W / 2, H / 2 - 0.05 * p.h, 0.9 * W);
    ctx.globalAlpha = 0.7; ctx.font = `800 ${0.06 * p.h}px ${o.font}`; ctx.fillText(o.artist.toUpperCase(), W / 2, H / 2 + 0.08 * p.h, 0.9 * W);
    ctx.restore();
    return;
  }
  const s = smartSceneAt(scenes, t);
  if (s) {
    if (s.light) { ctx.fillStyle = paperColor(t); ctx.fillRect(p.x, p.y, p.w, p.h); }
    ctx.save();
    ctx.beginPath(); ctx.rect(p.x, p.y, p.w, p.h); ctx.clip();
    drawKeywordOutline(ctx, W, p, s, t, o);
    drawText(ctx, W, p, s, t, o);
    ctx.restore();
  }
  ctx.restore();
}
