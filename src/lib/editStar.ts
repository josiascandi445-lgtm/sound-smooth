// Efeito EDIT STAR (VIP), ao estilo da referência "2- edit star":
//  - ecrã preto com um painel 16:9 ao centro; cada frase é uma cena, alternando painel vermelho-escuro (estrela branca) e preto (estrela vermelha);
//  - o painel vermelho "cresce" a partir do centro em forma de estrela / círculo (alternados) e o texto só entra depois;
//  - as palavras empilham-se de cima para baixo (entrelinha apertada, serifa a negrito, sombra), cada uma com fade e subida suave,
//    e flutuam numa onda muito leve que percorre a pilha; no fim da frase o texto desvanece.
// Determinístico: pré-visualização e exportação MP4 usam este mesmo desenho.
import type { LyricLine } from '../types';
import type { Typo } from '../../shared/style';
import { wordsFor } from './wordSync';

export const ES_PANEL = '#3B0500';
export const ES_ACCENT = '#BE0E00';
export const ES_MAX_WORDS = 6;
export const ES_HOLD = 1.0;
const WORD_FADE = 0.28;

export interface StarWord { text: string; start: number; end: number }
export interface StarScene {
  idx: number;
  words: StarWord[];
  start: number; end: number;
  /** painel vermelho (true) ou preto (false) */
  red: boolean;
  shape: 'star' | 'circle';
  growStart: number; growEnd: number;
  outStart: number; outEnd: number;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const easeInOut = (x: number) => { const c = clamp01(x); return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2; };
const easeOut = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);

/** Cada linha vira uma cena (linhas com mais de 6 palavras dividem-se em partes equilibradas). */
export function buildStarScenes(lines: LyricLine[]): StarScene[] {
  type Raw = { words: StarWord[]; start: number; end: number };
  const raws: Raw[] = [];
  const timed = lines.filter((l) => l.time >= 0 && l.text.trim());
  timed.forEach((l, i) => {
    let ws: StarWord[];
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
    const parts = Math.ceil(ws.length / ES_MAX_WORDS);
    const per = Math.ceil(ws.length / parts);
    for (let p = 0; p < parts; p++) {
      const chunk = ws.slice(p * per, (p + 1) * per);
      raws.push({ words: chunk, start: chunk[0].start, end: chunk[chunk.length - 1].end });
    }
  });
  raws.sort((a, b) => a.start - b.start);
  let redCount = 0;
  const scenes: StarScene[] = raws.map((r, idx) => {
    const red = idx % 2 === 0;
    const shape: 'star' | 'circle' = red ? (redCount++ % 2 === 0 ? 'star' : 'circle') : 'star';
    return { idx, words: r.words, start: r.start, end: r.end, red, shape, growStart: 0, growEnd: 0, outStart: 0, outEnd: 0 };
  });
  scenes.forEach((s, k) => {
    const prev = scenes[k - 1];
    const gap = prev ? s.start - prev.end : Infinity;
    const lead = 0.12;
    let grow = Math.max(0.15, Math.min(0.6, gap === Infinity ? 0.6 : gap * 0.55));
    grow = Math.min(grow, Math.max(0.15, s.start - lead)); // a 1.ª cena não começa antes de t = 0
    s.growEnd = s.start - lead;
    s.growStart = s.growEnd - grow;
    if (prev) {
      const fade = Math.max(0.12, Math.min(0.35, gap * 0.25));
      prev.outEnd = s.growStart;
      prev.outStart = Math.max(prev.start, s.growStart - fade);
    }
  });
  const last = scenes[scenes.length - 1];
  if (last) { last.outStart = last.end + ES_HOLD; last.outEnd = last.outStart + 0.4; }
  return scenes;
}

/** Cena em curso: a última cuja entrada já começou (a anterior fica até a próxima começar a crescer). */
export function starSceneAt(scenes: StarScene[], t: number): StarScene | null {
  let lo = 0, hi = scenes.length - 1, f = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (scenes[m].growStart <= t) { f = m; lo = m + 1; } else hi = m - 1; }
  return f < 0 ? null : scenes[f];
}

/** Opacidade global do texto da cena (desvanece no fim) e se o painel ainda existe. */
export function sceneAlpha(s: StarScene, t: number): number {
  if (t <= s.outStart) return 1;
  return 1 - clamp01((t - s.outStart) / Math.max(0.001, s.outEnd - s.outStart));
}

/** Estado de uma palavra da pilha: opacidade, deslocamento vertical (em em) e a onda suave que percorre a pilha. */
export function wordState(i: number, w: StarWord, t: number): { alpha: number; rise: number; wave: number } {
  const a = clamp01((t - w.start) / WORD_FADE);
  const e = easeOut(a);
  return { alpha: e, rise: (1 - e) * 0.3, wave: a > 0 ? Math.sin(2 * Math.PI * (t / 2.6 - i * 0.16)) * 0.035 : 0 };
}

export interface StarOptions { font: string; typo: Typo; title: string; artist: string }
type Ctx = CanvasRenderingContext2D;

/** Painel 16:9 centrado, ocupando toda a largura (em formatos horizontais ocupa o quadro todo). */
export function panelRect(W: number, H: number): { x: number; y: number; w: number; h: number } {
  const h = Math.min(H, (W * 9) / 16);
  return { x: 0, y: (H - h) / 2, w: W, h };
}

function starPath(ctx: Ctx, cx: number, cy: number, R: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? R : R * 0.382;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawStarGlyph(ctx: Ctx, cx: number, cy: number, R: number, color: string) {
  ctx.fillStyle = color;
  starPath(ctx, cx, cy, R);
  ctx.fill();
}

function drawStack(ctx: Ctx, W: number, p: { x: number; y: number; w: number; h: number }, t: number, s: StarScene, o: StarOptions, alpha: number) {
  const up = o.typo.upper;
  const words = s.words.map((w) => ({ ...w, text: up ? w.text.toUpperCase() : w.text }));
  let fs = 0.11 * p.h * (o.typo.size / 100);
  ctx.font = `800 ${fs}px ${o.font}`;
  const widest = Math.max(...words.map((w) => ctx.measureText(w.text).width));
  if (widest > 0.9 * W) fs *= (0.9 * W) / widest;
  ctx.font = `800 ${fs}px ${o.font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const pitch = 0.78 * fs * (o.typo.lineHeight / 120);
  const top = p.y + 0.21 * p.h + fs * 0.8;
  const accentIdx = !s.red && words.length >= 4 ? words.length - 1 : -1;
  words.forEach((w, i) => {
    const st = wordState(i, w, t);
    if (st.alpha <= 0.003) return;
    ctx.save();
    ctx.globalAlpha = st.alpha * alpha;
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowOffsetY = fs * 0.05;
    ctx.shadowBlur = fs * 0.04;
    ctx.fillStyle = i === accentIdx ? ES_ACCENT : '#FFFFFF';
    ctx.fillText(w.text, p.x + p.w / 2, top + i * pitch + (st.rise + st.wave) * fs, 0.95 * W);
    ctx.restore();
  });
}

/** Desenha UMA imagem do Edit Star. `t` já inclui o ajuste de sincronização. */
export function drawEditStar(ctx: Ctx, W: number, H: number, t: number, scenes: StarScene[], o: StarOptions): void {
  ctx.save();
  (ctx as unknown as { letterSpacing: string }).letterSpacing = '0px';
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  const p = panelRect(W, H);
  const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
  const glyphR = 0.03 * p.h, glyphY = p.y + p.h - 0.075 * p.h;
  const s = starSceneAt(scenes, t);

  if (!scenes.length) {
    // sem letra sincronizada: painel com título e artista
    ctx.fillStyle = ES_PANEL; ctx.fillRect(p.x, p.y, p.w, p.h);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `800 ${0.1 * p.h}px ${o.font}`; ctx.fillText(o.title, cx, cy - 0.05 * p.h, 0.9 * W);
    ctx.globalAlpha = 0.7; ctx.font = `800 ${0.06 * p.h}px ${o.font}`; ctx.fillText(o.artist, cx, cy + 0.07 * p.h, 0.9 * W);
    ctx.globalAlpha = 1; drawStarGlyph(ctx, cx, glyphY, glyphR, '#fff');
    ctx.restore();
    return;
  }
  if (!s) { ctx.restore(); return; }

  const alpha = sceneAlpha(s, t);
  const gone = t >= s.outEnd && s.idx === scenes.length - 1; // fim da música: volta ao preto
  if (gone) { ctx.restore(); return; }

  if (s.red) {
    // painel vermelho a crescer a partir do centro (estrela ou círculo), recortado ao painel
    const g = clamp01((t - s.growStart) / Math.max(0.001, s.growEnd - s.growStart));
    ctx.save();
    ctx.beginPath(); ctx.rect(p.x, p.y, p.w, p.h); ctx.clip();
    ctx.fillStyle = ES_PANEL;
    if (g >= 1) ctx.fillRect(p.x, p.y, p.w, p.h);
    else {
      const half = Math.hypot(p.w / 2, p.h / 2);
      const r0 = 0.06 * p.h;
      const rmax = s.shape === 'star' ? half / 0.382 : half;
      const R = r0 * Math.pow(rmax / r0, easeInOut(g));
      if (s.shape === 'star') { starPath(ctx, cx, cy, R); ctx.fill(); }
      else { ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.restore();
    if (g > 0.5) drawStarGlyph(ctx, cx, glyphY, glyphR, '#fff');
  } else if (t >= s.growStart) {
    drawStarGlyph(ctx, cx, glyphY, glyphR, ES_ACCENT);
  }
  if (t >= s.growEnd - 0.001) drawStack(ctx, W, p, t, s, o, alpha);
  ctx.restore();
}
