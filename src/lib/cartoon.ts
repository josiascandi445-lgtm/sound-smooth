// Efeito CARTOON SINGING (VIP), ao estilo da referência "6- cartoon singing": um boneco desenhado à mão (cabeça redonda,
// mãos soltas) num papel claro "canta" a letra: a boca abre ao ritmo de cada palavra e da energia da música, os olhos piscam,
// as mãos saltam a cada palavra, a cabeça salta de sítio de frase em frase e as palavras vão aparecendo ao lado, escritas à mão.
// Tudo é desenhado por código (sem imagens nem serviços externos) e é determinístico (o "tremido" do traço muda a 12 imagens/s).
// Pré-visualização e exportação MP4 usam este mesmo desenho; a energia vem do áudio (--energy / energia da exportação).
import type { LyricLine } from '../types';
import type { Typo } from '../../shared/style';
import { wordsFor } from './wordSync';

export const CT_PAPER = '#F6F4EF';
export const CT_INK = '#141414';
export const CT_TAIL = 0.6;
export const CT_MAX_WORDS = 7;
const BOIL_FPS = 12;

export interface CartoonWord { text: string; start: number; end: number; h1: number; h2: number; big: boolean }
export interface CartoonScene { idx: number; words: CartoonWord[]; start: number; end: number; hx: number; hy: number; eyes: 0 | 1 | 2 }

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export function hash01(a: number, b = 0, c = 0): number { const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return x - Math.floor(x); }

/** Posições (frações do quadro) onde a cabeça "pousa"; a cada frase muda. */
export const ANCHORS: [number, number][] = [[0.3, 0.5], [0.68, 0.42], [0.34, 0.62], [0.64, 0.58], [0.3, 0.4], [0.7, 0.52]];

export function buildCartoonScenes(lines: LyricLine[]): CartoonScene[] {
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
    const parts = Math.ceil(ws.length / CT_MAX_WORDS), per = Math.ceil(ws.length / parts);
    for (let p = 0; p < parts; p++) raw.push({ words: ws.slice(p * per, (p + 1) * per) });
  });
  raw.sort((a, b) => a.words[0].start - b.words[0].start);
  let prev = -1;
  return raw.map((r, idx) => {
    const words: CartoonWord[] = r.words.map((w, i) => ({ ...w, h1: hash01(idx, i, 1), h2: hash01(idx, i, 2), big: hash01(idx, i, 3) < 0.22 && w.text.length <= 8 }));
    let a = Math.floor(hash01(idx, 9, 9) * ANCHORS.length);
    if (a === prev) a = (a + 1) % ANCHORS.length;
    prev = a;
    const start = words[0].start;
    const next = raw[idx + 1]?.words[0].start ?? Infinity;
    const end = Math.min(words[words.length - 1].end + CT_TAIL, next);
    return { idx, words, start, end: Math.max(end, start + 0.4), hx: ANCHORS[a][0], hy: ANCHORS[a][1], eyes: Math.floor(hash01(idx, 5, 5) * 3) as 0 | 1 | 2 };
  });
}

export function cartoonSceneAt(scenes: CartoonScene[], t: number): CartoonScene | null {
  let lo = 0, hi = scenes.length - 1, f = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (scenes[m].start <= t) { f = m; lo = m + 1; } else hi = m - 1; }
  return f >= 0 ? scenes[f] : null;   // a cabeça fica sempre na última posição; o texto é que desaparece (ver textAlpha)
}
/** Opacidade do texto da cena (desvanece no fim, sem texto antes/depois). */
export function textAlpha(s: CartoonScene, t: number): number {
  if (t < s.start) return 0;
  return 1 - clamp01((t - (s.end - 0.2)) / 0.2);
}

/** Abertura da boca (0 fechada .. 1 aberta): palavra a ser cantada → vibra; modulada pela energia; fora das palavras, quase fechada. */
export function mouthOpen(scene: CartoonScene | null, t: number, energy: number): number {
  const e = clamp01(energy);
  if (!scene) return 0.05;
  for (const w of scene.words) {
    if (t >= w.start - 0.03 && t < w.end + 0.06) {
      const ph = Math.abs(Math.sin((t - w.start) * Math.PI * (4 + 5 * w.h1)));
      return clamp01((0.3 + 0.7 * ph) * (0.55 + 0.9 * e));
    }
  }
  return 0.05 + 0.1 * e;
}
/** Forma da boca para a palavra atual: 0 'o', 1 larga, 2 sorriso. */
export function mouthShape(scene: CartoonScene | null, t: number): 0 | 1 | 2 {
  if (!scene) return 2;
  let cur = scene.words[0];
  for (const w of scene.words) if (w.start <= t + 0.03) cur = w;
  return Math.floor(cur.h2 * 3) as 0 | 1 | 2;
}
/** Piscar determinístico: ~0,13 s a cada ~2,7 s. */
export function blinking(t: number): boolean { return (t % 2.7) < 0.13 || ((t + 1.1) % 4.3) < 0.12; }
/** Impulso (1 → 0) logo após o início da palavra mais recente. */
export function kick(scene: CartoonScene | null, t: number): number {
  if (!scene) return 0;
  let k = 0;
  for (const w of scene.words) if (w.start <= t) k = Math.exp(-(t - w.start) * 7); else break;
  return k;
}

export interface CartoonOptions { font: string; typo: Typo; title: string; artist: string; energy?: number }
type Ctx = CanvasRenderingContext2D;

const easeOutBack = (u: number) => { const c1 = 1.7, c3 = c1 + 1, x = clamp01(u) - 1; return 1 + c3 * x * x * x + c1 * x * x; };

function wobblyCircle(ctx: Ctx, cx: number, cy: number, r: number, seed: number, amp: number, squashY = 1) {
  const N = 36;
  ctx.beginPath();
  for (let k = 0; k <= N; k++) {
    const a = (k / N) * Math.PI * 2;
    const rr = r * (1 + amp * (hash01(seed, k % N) - 0.5) * 2);
    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr * squashY;
    if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawHand(ctx: Ctx, x: number, y: number, s: number, rot: number, seed: number, flip: number) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(flip, 1);
  ctx.beginPath();
  const pts: [number, number][] = [[-1, -0.2], [-0.7, -0.9], [0, -1.05], [0.7, -0.8], [1.05, -0.1], [0.8, 0.8], [0, 1], [-0.8, 0.7]];
  pts.forEach(([px, py], i) => {
    const j = (hash01(seed, i) - 0.5) * 0.12;
    const X = (px + j) * s, Y = (py + j) * s * 0.9;
    if (i === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
  });
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // polegar
  ctx.beginPath(); ctx.moveTo(-0.2 * s, -0.9 * s); ctx.quadraticCurveTo(0.1 * s, -1.6 * s, 0.55 * s, -1.0 * s); ctx.stroke();
  ctx.restore();
}

function layoutText(ctx: Ctx, s: CartoonScene, vis: CartoonWord[], fsS: number, fsB: number, font: string, maxW: number, upper: boolean) {
  const lines: { items: { w: CartoonWord; x: number; fs: number; text: string; width: number }[]; h: number; width: number }[] = [];
  let cur: typeof lines[number] = { items: [], h: 0, width: 0 };
  const gap = fsS * 0.35;
  for (const w of vis) {
    const big = w.big || upper;
    const fs = big ? fsB : fsS;
    const text = w.big ? w.text.toUpperCase() : w.text;
    ctx.font = `400 ${fs}px ${font}`;
    const width = ctx.measureText(text).width;
    if (cur.items.length && cur.width + gap + width > maxW) { lines.push(cur); cur = { items: [], h: 0, width: 0 }; }
    cur.items.push({ w, x: cur.width ? cur.width + gap : 0, fs, text, width });
    cur.width = (cur.width ? cur.width + gap : 0) + width;
    cur.h = Math.max(cur.h, fs);
  }
  if (cur.items.length) lines.push(cur);
  return lines;
}

/** Desenha UMA imagem do Cartoon Singing. `t` já inclui o ajuste de sincronização. */
export function drawCartoon(ctx: Ctx, W: number, H: number, t: number, scenes: CartoonScene[], o: CartoonOptions): void {
  ctx.save();
  (ctx as unknown as { letterSpacing: string }).letterSpacing = '0px';
  ctx.globalAlpha = 1;
  const m = Math.min(W, H);
  const energy = clamp01(o.energy ?? 0);
  const boil = Math.floor(t * BOIL_FPS);

  // papel + fibras ténues + vinheta
  ctx.fillStyle = CT_PAPER; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#8A8478'; ctx.lineWidth = 1;
  for (let k = 0; k < 40; k++) {
    ctx.globalAlpha = 0.05; ctx.beginPath();
    const x = hash01(k, 1) * W, y = hash01(k, 2) * H, a = hash01(k, 3) * Math.PI, l = 10 + hash01(k, 4) * 30;
    ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const v = ctx.createRadialGradient(W / 2, H / 2, m * 0.3, W / 2, H / 2, Math.max(W, H) * 0.8);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(60,50,30,0.10)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);

  const s = cartoonSceneAt(scenes, t);
  const prev = s && s.idx > 0 ? scenes[s.idx - 1] : null;
  const R = 0.1 * m;
  const lw = Math.max(2, 0.0065 * m);
  ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = CT_INK; ctx.fillStyle = CT_PAPER;

  // posição da cabeça: salta da âncora anterior para a atual no início da cena
  const tx = s ? s.hx : 0.5, ty = s ? s.hy : 0.5;
  const px = prev ? prev.hx : 0.5, py = prev ? prev.hy : 0.5;
  const jt = s ? clamp01((t - s.start + 0.08) / 0.3) : 1;
  const e = easeOutBack(jt);
  const hopArc = s ? Math.sin(Math.PI * clamp01(jt)) * 0.06 * H : 0;
  const k = kick(s, t);
  const hx = (px + (tx - px) * e) * W;
  const hy = (py + (ty - py) * e) * H - hopArc - k * 0.012 * m - energy * 0.01 * m * Math.abs(Math.sin(t * 6));
  const tilt = Math.sin(t * 2.6) * 0.06 + (k * 0.05);

  // mãos soltas (saltam a cada palavra e com a energia)
  const handS = R * 0.34;
  const sway = (ph: number) => Math.sin(t * 5 + ph) * R * (0.12 + 0.35 * energy);
  const seedH = Math.floor(boil * 0.5);
  ctx.save();
  const lx = hx - R * 1.55, rx = hx + R * 1.55;
  drawHand(ctx, lx, hy + R * 0.35 + sway(0) - k * R * 0.9, handS, -0.4 + sway(1) / R, seedH, 1);
  drawHand(ctx, rx, hy + R * 0.35 + sway(2) - k * R * 0.6, handS, 0.4 + sway(3) / R, seedH + 7, -1);
  ctx.restore();

  // cabeça
  ctx.save(); ctx.translate(hx, hy); ctx.rotate(tilt); ctx.translate(-hx, -hy);
  const open = mouthOpen(s, t, energy);
  const squash = 1 + (open - 0.3) * 0.04;
  wobblyCircle(ctx, hx, hy, R, boil, 0.012, squash);
  ctx.fill(); ctx.stroke();
  // olhos
  const ey = hy - R * 0.18, ex = R * 0.36;
  const variant = s ? s.eyes : 0;
  ctx.fillStyle = CT_INK;
  const blink = blinking(t);
  for (const sgn of [-1, 1]) {
    const x = hx + sgn * ex;
    if (blink || variant === 1) { ctx.beginPath(); ctx.moveTo(x - R * 0.12, ey); ctx.lineTo(x + R * 0.12, ey + (variant === 1 ? 0.01 : 0) * R); ctx.stroke(); }
    else if (variant === 2) { ctx.beginPath(); ctx.arc(x, ey, R * 0.13, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.arc(x + R * 0.02, ey + R * 0.01, R * 0.04, 0, Math.PI * 2); ctx.fill(); }
    else { ctx.beginPath(); ctx.arc(x, ey, R * 0.065, 0, Math.PI * 2); ctx.fill(); }
  }
  // boca
  const shape = mouthShape(s, t);
  const my = hy + R * 0.42;
  ctx.fillStyle = CT_INK;
  if (open < 0.14) {
    ctx.beginPath(); ctx.moveTo(hx - R * 0.2, my); ctx.quadraticCurveTo(hx, my + R * (shape === 2 ? 0.14 : 0.04), hx + R * 0.2, my); ctx.stroke();
  } else {
    const mw = R * (shape === 1 ? 0.42 : shape === 0 ? 0.2 : 0.3), mh = R * (0.06 + 0.3 * open);
    ctx.beginPath(); ctx.ellipse(hx, my + mh * 0.4, mw, mh, 0, 0, Math.PI * 2); ctx.fillStyle = '#2A1A1A'; ctx.fill(); ctx.stroke();
    if (open > 0.6 && shape !== 0) { ctx.beginPath(); ctx.ellipse(hx, my + mh * 0.9, mw * 0.5, mh * 0.35, 0, 0, Math.PI * 2); ctx.fillStyle = '#C86A6A'; ctx.fill(); }
  }
  ctx.restore();

  // texto escrito à mão ao lado da cabeça
  if (s) {
    const a = textAlpha(s, t);
    const vis = s.words.filter((w) => t >= w.start);
    if (a > 0 && vis.length) {
      const right = s.hx < 0.5;
      const room = (right ? W - (hx + R * 1.9) : hx - R * 1.9) - 0.05 * W;
      const maxW = Math.max(0.28 * W, room);
      const fsS = 0.06 * m * (o.typo.size / 100), fsB = 0.085 * m * (o.typo.size / 100);
      const lines = layoutText(ctx, s, vis, fsS, fsB, o.font, maxW, !!o.typo.upper);
      const startX = right ? hx + R * 1.8 : hx - R * 1.8;
      let y = hy - R * 0.9;
      ctx.fillStyle = CT_INK; ctx.textBaseline = 'alphabetic';
      lines.forEach((ln, li) => {
        const lh = ln.h * 1.05;
        for (const it of ln.items) {
          const age = t - it.w.start;
          const pop = easeOutBack(age / 0.14);
          ctx.save();
          ctx.globalAlpha = a * clamp01(age / 0.05);
          const jx = (hash01(boil, li, it.w.h1 * 10) - 0.5) * 0.012 * m, jy = (hash01(boil, li, it.w.h2 * 10 + 1) - 0.5) * 0.012 * m;
          const x = right ? startX + it.x : startX - ln.width + it.x;
          ctx.translate(x + jx, y + jy + (li ? 0 : 0));
          ctx.rotate((it.w.h1 - 0.5) * 0.08);
          ctx.scale(0.7 + 0.3 * pop, 0.7 + 0.3 * pop);
          ctx.font = `400 ${it.fs}px ${o.font}`;
          ctx.textAlign = 'left';
          ctx.fillText(it.text, 0, 0);
          ctx.restore();
        }
        y += lh;
      });
      ctx.globalAlpha = 1;
    }
  } else if (!scenes.length) {
    ctx.fillStyle = CT_INK; ctx.textAlign = 'center'; ctx.font = `400 ${0.06 * m}px ${o.font}`;
    ctx.fillText(o.title, W / 2, H * 0.78, 0.9 * W);
    ctx.globalAlpha = 0.6; ctx.font = `400 ${0.04 * m}px ${o.font}`; ctx.fillText(o.artist, W / 2, H * 0.84, 0.9 * W);
  }
  ctx.restore();
}
