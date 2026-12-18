// Efeito EDIT LETTER (VIP): tipografia cinética a ecrã inteiro, ao estilo da referência.
//  - dois fundos (bordô / creme) que alternam a cada cena, com corte seco;
//  - linhas curtas (≤ 3 palavras): cada palavra aparece sozinha, GIGANTE, no instante em que é cantada;
//  - linhas longas: o texto vai sendo escrito palavra a palavra, centrado, e as letras "editam-se"
//    (deslocam-se, sobrepõem-se à vizinha, cursor) ao chegarem.
// Tudo aqui é determinístico (mesmo `t` → mesmo desenho): a pré-visualização e a exportação MP4 usam este ficheiro.
import type { LyricLine } from '../types';
import type { Typo } from '../../shared/style';
import { wordsFor } from './wordSync';

export const EL_DARK = '#600600';
export const EL_LIGHT = '#FDE0AB';
/** linhas com este nº de palavras (ou menos) mostram cada palavra gigante */
export const EL_BIG_MAX_WORDS = 3;
/** quanto tempo uma cena fica no ecrã depois da última palavra, se não vier outra logo */
export const EL_HOLD = 1.1;
/** duração da "edição" das letras de uma palavra que acabou de chegar */
export const EL_EDIT = 0.22;
const STAGGER = 0.022;

export interface ELWord { text: string; start: number; end: number }
export type ELScene =
  | { kind: 'big'; idx: number; word: string; start: number; end: number }
  | { kind: 'small'; idx: number; words: ELWord[]; start: number; end: number };

const clean = (w: string) => w.replace(/[^\p{L}\p{N}']/gu, '');

/** Converte a letra sincronizada em cenas. Usa só linhas com texto e tempo; os tempos por palavra vêm da sincronização existente. */
export function buildScenes(lines: LyricLine[]): ELScene[] {
  const out: ELScene[] = [];
  const timed = lines.filter((l) => l.time >= 0 && l.text.trim());
  timed.forEach((l, i) => {
    let ws: ELWord[];
    const real = wordsFor(l);
    if (real) ws = real.map((w) => ({ text: w.text, start: w.start, end: w.end }));
    else {
      // sem tempos por palavra: distribui dentro da linha (o editor normal faz o mesmo ao carregar)
      const toks = l.text.split(/\s+/).filter(Boolean);
      const end = timed[i + 1]?.time ?? l.time + Math.max(1.5, toks.length * 0.4);
      const step = Math.max(0.05, (end - l.time) / Math.max(1, toks.length));
      ws = toks.map((text, k) => ({ text, start: l.time + k * step, end: l.time + (k + 1) * step }));
    }
    ws = ws.filter((w) => w.text.trim());
    if (!ws.length) return;
    if (ws.length <= EL_BIG_MAX_WORDS) {
      ws.forEach((w) => {
        const word = clean(w.text);
        if (word) out.push({ kind: 'big', idx: out.length, word: word.toUpperCase(), start: w.start, end: w.end });
      });
    } else out.push({ kind: 'small', idx: out.length, words: ws, start: ws[0].start, end: ws[ws.length - 1].end });
  });
  // ordem temporal estável e índices consecutivos (a cor do fundo depende do índice)
  out.sort((a, b) => a.start - b.start);
  out.forEach((s, i) => (s.idx = i));
  return out;
}

/** Cena em curso em `t`: a última que já começou. `scene` é null quando passou o tempo de permanência (ecrã só com a cor). */
export function sceneAt(scenes: ELScene[], t: number): { scene: ELScene | null; idx: number } {
  let lo = 0, hi = scenes.length - 1, found = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (scenes[m].start <= t) { found = m; lo = m + 1; } else hi = m - 1;
  }
  if (found < 0) return { scene: null, idx: 0 };
  const s = scenes[found];
  const next = scenes[found + 1];
  const visibleUntil = Math.min(next ? next.start : Infinity, s.end + EL_HOLD);
  return { scene: t < visibleUntil || (next && t >= next.start) ? s : null, idx: found };
}

export const sceneColors = (idx: number) => (idx % 2 === 0 ? { bg: EL_DARK, fg: EL_LIGHT } : { bg: EL_LIGHT, fg: EL_DARK });

/* ---- aleatório determinístico ---- */
function rnd(a: number, b = 0, c = 0): number {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return ((h >>> 0) % 100000) / 100000;
}

export interface LetterFx { dx: number; dy: number; ghost: number; show: boolean; caret: number }
const easeOut = (x: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);

/**
 * Estado da "edição" de uma letra. `age` = segundos desde que a letra devia surgir.
 * - antes de surgir: não se vê;
 * - durante EL_EDIT: desloca-se (em em) e mostra por cima a letra vizinha (`ghost` = 0..1 de opacidade) → o efeito "tt" da referência;
 * - depois: em repouso.
 */
export function letterFx(age: number, seed: number, j: number): LetterFx {
  if (age < 0) return { dx: 0, dy: 0, ghost: 0, show: false, caret: 0 };
  const k = Math.min(1, age / EL_EDIT);
  const rest = easeOut(k);
  const amp = 1 - rest;
  return {
    dx: amp > 0 ? (rnd(seed, j, 1) - 0.5) * 0.34 * amp : 0,
    dy: amp > 0 ? (rnd(seed, j, 2) - 0.5) * 0.16 * amp : 0,
    ghost: k < 0.7 ? 0.8 * (1 - k / 0.7) : 0,
    show: true,
    caret: age < EL_EDIT * 1.1 ? 1 - age / (EL_EDIT * 1.1) : 0,
  };
}

export interface ELOptions {
  /** pilha CSS da fonte (ex.: `"Anton", system-ui, sans-serif`) */
  font: string;
  typo: Typo;
  title: string;
  artist: string;
}

type Ctx = CanvasRenderingContext2D;

function capHeightRatio(ctx: Ctx): number {
  const m = ctx.measureText('H');
  const r = m.actualBoundingBoxAscent / (parseFloat(ctx.font.match(/([\d.]+)px/)?.[1] ?? '100') || 100);
  return r > 0.3 && r < 1.2 ? r : 0.72;
}

function drawBig(ctx: Ctx, W: number, H: number, t: number, s: Extract<ELScene, { kind: 'big' }>, o: ELOptions, fg: string) {
  const text = s.word;
  ctx.font = `400 100px ${o.font}`;
  const cap = capHeightRatio(ctx);
  const sizeK = o.typo.size / 100;
  let fs = (0.5 * H * sizeK) / cap; // altura das maiúsculas ≈ metade do ecrã (referência)
  const extra = (o.typo.spacing / 100);
  const widthAt = (px: number) => { ctx.font = `400 ${px}px ${o.font}`; return ctx.measureText(text).width + extra * px * text.length; };
  const maxW = 0.9 * W;
  const w0 = widthAt(fs);
  if (w0 > maxW) fs *= maxW / w0;
  ctx.font = `400 ${fs}px ${o.font}`;
  const capPx = cap * fs;
  const baseY = H / 2 + capPx / 2;
  const total = widthAt(fs);
  const x = (W - total) / 2;
  ctx.fillStyle = fg;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const q = Math.floor(t * 12); // "ferve" a 12 imagens/s, como na referência
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const pre = ctx.measureText(text.slice(0, i)).width + extra * fs * i;
    const dx = (rnd(s.idx, i, q) - 0.5) * 0.014 * fs;
    const dy = (rnd(s.idx, i + 50, q) - 0.5) * 0.014 * fs;
    const rot = (rnd(s.idx, i + 99, q) - 0.5) * 0.012;
    const cx = x + pre + ctx.measureText(ch).width / 2;
    ctx.save();
    ctx.translate(cx + dx, baseY + dy);
    ctx.rotate(rot);
    ctx.fillText(ch, -ctx.measureText(ch).width / 2, 0);
    ctx.restore();
  }
}

/** divide as palavras da linha em 1 ou 2 filas (decidido com a linha COMPLETA, para o texto não "saltar" enquanto é escrito) */
function splitRows(ctx: Ctx, words: ELWord[], fs: number, maxW: number, font: string, upper: boolean): number[] {
  ctx.font = `400 ${fs}px ${font}`;
  const txt = words.map((w) => (upper ? w.text.toUpperCase() : w.text)).join(' ');
  if (ctx.measureText(txt).width <= maxW || words.length < 2) return [0];
  let best = 1, bestDiff = Infinity;
  for (let k = 1; k < words.length; k++) {
    const a = ctx.measureText(words.slice(0, k).map((w) => w.text).join(' ')).width;
    const b = ctx.measureText(words.slice(k).map((w) => w.text).join(' ')).width;
    const d = Math.abs(a - b);
    if (d < bestDiff) { bestDiff = d; best = k; }
  }
  return [0, best];
}

function drawSmall(ctx: Ctx, W: number, H: number, t: number, s: Extract<ELScene, { kind: 'small' }>, o: ELOptions, fg: string) {
  const up = o.typo.upper;
  const base = 0.1 * Math.min(W, H) * (o.typo.size / 100); // ≈ 0,1 do lado menor (horizontal: 10 % da altura; vertical: 10 % da largura)
  const maxW = 0.86 * W;
  const words = s.words.map((w) => ({ ...w, text: up ? w.text.toUpperCase() : w.text }));
  // tamanho: encolhe até 62 % para caber numa fila; se ainda não couber, usa 2 filas
  let fs = base;
  ctx.font = `400 ${fs}px ${o.font}`;
  const full = words.map((w) => w.text).join(' ');
  const wfull = ctx.measureText(full).width;
  if (wfull > maxW) fs = Math.max(base * 0.62, base * (maxW / wfull));
  const rowsStart = splitRows(ctx, words, fs, maxW, o.font, false);
  const rows = rowsStart.map((a, r) => words.slice(a, rowsStart[r + 1] ?? words.length));
  const lh = (o.typo.lineHeight / 100) * fs;
  ctx.font = `400 ${fs}px ${o.font}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const extra = (o.typo.spacing / 100) * fs;
  const space = ctx.measureText(' ').width;
  const y0 = H / 2 - ((rows.length - 1) * lh) / 2;

  // letra "em edição" extra: quando chega uma palavra, uma letra anterior também se edita (seed estável por palavra)
  const visible = words.filter((w) => t >= w.start);
  const lastW = visible[visible.length - 1];

  rows.forEach((row, r) => {
    const vis = row.filter((w) => t >= w.start);
    if (!vis.length) return;
    const widthOf = (ws: ELWord[]) => ws.reduce((a, w, i) => a + ctx.measureText(w.text).width + extra * w.text.length + (i ? space : 0), 0);
    let x = (W - widthOf(vis)) / 2;
    const y = y0 + r * lh;
    for (const w of vis) {
      const wi = words.indexOf(w);
      const chars = [...w.text];
      let cx = x;
      for (let j = 0; j < chars.length; j++) {
        const age = t - (w.start + j * STAGGER);
        const fx = letterFx(age, s.idx * 131 + wi, j);
        const cw = ctx.measureText(chars[j]).width;
        if (fx.show) {
          ctx.fillStyle = fg;
          const px = cx + fx.dx * fs, py = y + fx.dy * fs;
          ctx.fillText(chars[j], px, py);
          if (fx.ghost > 0.02) {
            const nb = chars[j + 1] ?? chars[j - 1];
            if (nb) {
              ctx.save();
              ctx.globalAlpha = fx.ghost;
              ctx.fillText(nb, cx + (rnd(s.idx * 131 + wi, j, 7) - 0.3) * 0.28 * fs * fx.ghost, py);
              ctx.restore();
            }
          }
        }
        if (w === lastW && j === Math.min(chars.length - 1, Math.max(0, Math.floor((t - w.start) / STAGGER)))) {
          // cursor: só junto da letra escrita mais recentemente; apaga-se logo a seguir
          const since = t - (w.start + j * STAGGER);
          const a = since < 0 ? 0 : 1 - since / (EL_EDIT * 1.4);
          if (a > 0.02) {
            ctx.save();
            ctx.globalAlpha = a;
            ctx.fillStyle = fg;
            ctx.fillRect(cx + cw + 0.05 * fs, y - 0.42 * fs, Math.max(1, 0.07 * fs), 0.84 * fs);
            ctx.restore();
          }
        }
        cx += cw + extra;
      }
      x += ctx.measureText(w.text).width + extra * chars.length + space;
    }
  });
  // edição secundária: uma letra de uma palavra anterior "treme" quando chega a seguinte (visível por 0.16 s)
  if (lastW && visible.length > 1) {
    const age = t - lastW.start - 0.07;
    if (age > 0 && age < 0.16) {
      const wi = words.indexOf(lastW);
      const prev = visible[Math.floor(rnd(s.idx, wi, 9) * (visible.length - 1))];
      const row = rows.find((rw) => rw.includes(prev));
      if (row) {
        const r = rows.indexOf(row);
        const vis = row.filter((w) => t >= w.start);
        const widthOf = (ws: ELWord[]) => ws.reduce((a, w, i) => a + ctx.measureText(w.text).width + extra * w.text.length + (i ? space : 0), 0);
        let x = (W - widthOf(vis)) / 2;
        for (const w of vis) { if (w === prev) break; x += ctx.measureText(w.text).width + extra * w.text.length + space; }
        const j = Math.floor(rnd(s.idx, wi, 10) * prev.text.length);
        const pre = ctx.measureText(prev.text.slice(0, j)).width + extra * j;
        const ch = prev.text[j];
        if (ch && ch !== ' ') {
          const k = 1 - age / 0.16;
          ctx.save();
          ctx.globalAlpha = 0.9 * k;
          ctx.fillStyle = fg;
          ctx.fillText(prev.text[j + 1] ?? prev.text[j - 1] ?? ch, x + pre + (rnd(s.idx, wi, 11) - 0.5) * 0.4 * fs * k, y0 + r * lh);
          ctx.restore();
        }
      }
    }
  }
}

/** Desenha UMA imagem do Edit Letter. `t` já inclui o ajuste de sincronização. Ocupa o canvas inteiro. */
export function drawEditLetter(ctx: Ctx, W: number, H: number, t: number, scenes: ELScene[], o: ELOptions): void {
  const { scene, idx } = sceneAt(scenes, t);
  const { bg, fg } = sceneColors(idx);
  ctx.save();
  (ctx as unknown as { letterSpacing: string }).letterSpacing = '0px';
  ctx.globalAlpha = 1;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  if (scene?.kind === 'big') drawBig(ctx, W, H, t, scene, o, fg);
  else if (scene?.kind === 'small') drawSmall(ctx, W, H, t, scene, o, fg);
  else if (!scenes.length && (o.title || o.artist)) {
    // sem letra sincronizada: título e artista, para o vídeo não ficar vazio
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `400 ${0.085 * H}px ${o.font}`;
    ctx.fillText(o.title, W / 2, H / 2 - 0.05 * H, 0.86 * W);
    ctx.globalAlpha = 0.7;
    ctx.font = `400 ${0.05 * H}px ${o.font}`;
    ctx.fillText(o.artist, W / 2, H / 2 + 0.05 * H, 0.86 * W);
  }
  ctx.restore();
}
