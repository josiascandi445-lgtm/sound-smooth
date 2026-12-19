import type { LyricLine } from '../types';
import { activeIndex } from '../lib/lrc';
import { wordProgress, wordsFor } from '../lib/wordSync';
import { shade } from '../lib/palette';
import { ICONS } from './iconPaths';
import { buildScenes, drawEditLetter } from '../lib/editLetter';
import { buildStarScenes, drawEditStar } from '../lib/editStar';
import { buildSmartScenes, drawSmartBg } from '../lib/smartBg';
import { buildMoveScenes, drawSmartMove } from '../lib/smartMove';
import { buildMediaWords, drawMediaEdit } from '../lib/mediaEdit';
import { buildCartoonScenes, drawCartoon } from '../lib/cartoon';
import { DEFAULT_TYPO, isEditLetter, isEditStar, isSmartBg, isSmartMove, isMediaEdit, isCartoon, isPremiumEffect, wordFx, type LayoutId, type LyricEffectId, type Typo } from '../../shared/style';

export interface SceneInput {
  layout: LayoutId;
  width: number;
  height: number;
  palette: string[];
  title: string;
  artist: string;
  cover: HTMLImageElement | null;
  logo: HTMLImageElement | null;
  lyrics: LyricLine[];
  synced: boolean;
  offset: number;
  showControls: boolean;
  volume: number;
  trackDuration: number;
  /** pilha CSS da fonte da legenda, ex.: `"Lato", system-ui, sans-serif` */
  lyricFont: string;
  /** efeito de preenchimento da letra */
  effect: LyricEffectId;
  /** tipografia avançada (omitida = comportamento original) */
  typo?: Typo;
}

export interface Scene {
  draw(t: number, energy: number): void;
}

/** Interface (título, artista, tempos): fonte do sistema. A legenda usa `input.lyricFont`. */
const UI = "-apple-system, 'SF Pro Display', 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (x: number) => x * x * (3 - 2 * x);
const easeOut = (x: number) => 1 - Math.pow(1 - clamp(x), 3.2);

/** mistura duas cores hex: k=0 → a, k=1 → b */
const mixHex = (a: string, b: string, k: number): string => {
  const [r1, g1, b1] = rgb(a), [r2, g2, b2] = rgb(b);
  const m = (x: number, y: number) => Math.round(x + (y - x) * clamp(k));
  return `rgb(${m(r1, r2)},${m(g1, g2)},${m(b1, b2)})`;
};

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const rgba = (hex: string, a: number) => {
  const [r, g, b] = rgb(hex);
  return `rgba(${r},${g},${b},${a})`;
};
const fmt = (s: number) => {
  s = Math.max(0, s);
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
};

type Ctx = CanvasRenderingContext2D;

function wrap(ctx: Ctx, text: string, maxW: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const rows: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (cur && ctx.measureText(test).width > maxW) {
      rows.push(cur);
      cur = w;
    } else cur = test;
  }
  if (cur) rows.push(cur);
  return rows.length ? rows : [''];
}

function ellipsis(ctx: Ctx, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t + '…';
}

interface LineLayout { rows: string[]; size: number; h: number; top: number; gap: boolean }

const setLS = (c: Ctx, px: number) => { (c as unknown as { letterSpacing: string }).letterSpacing = `${px}px`; };

function layoutLyrics(ctx: Ctx, lines: LyricLine[], maxW: number, fs: number, font: string, typo: Typo): LineLayout[] {
  let acc = 0;
  const lh = typo.lineHeight / 100;
  const out = lines.map((l) => {
    const gap = !l.text;
    const size = gap ? fs * 0.8 : fs;
    ctx.font = `400 ${size}px ${font}`;
    setLS(ctx, (typo.spacing / 100) * size);
    const rows = wrap(ctx, gap ? '♪' : typo.upper ? l.text.toUpperCase() : l.text, maxW);
    const h = rows.length * size * lh + 0.64 * size;
    const o = { rows, size, h, top: acc, gap };
    acc += h;
    return o;
  });
  setLS(ctx, 0);
  return out;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawCover(ctx: Ctx, img: HTMLImageElement | null, logo: HTMLImageElement | null, x: number, y: number, s: number, r: number, shadow: [number, number, number]) {
  ctx.save();
  ctx.shadowColor = `rgba(0,0,0,${shadow[2]})`;
  ctx.shadowOffsetY = shadow[0];
  ctx.shadowBlur = shadow[1];
  roundRect(ctx, x, y, s, s, r);
  ctx.fillStyle = '#0b0b0d';
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, x, y, s, s, r);
  ctx.clip();
  if (img) {
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, x, y, s, s);
  } else if (logo) {
    const lw = s * 0.7;
    const lh = lw * (logo.naturalHeight / logo.naturalWidth);
    ctx.drawImage(logo, x + (s - lw) / 2, y + (s - lh) / 2, lw, lh);
  }
  ctx.restore();
}

function drawIcon(ctx: Ctx, d: string, cx: number, cy: number, size: number, opts: { flip?: boolean; label?: string } = {}) {
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.save();
  if (opts.flip) {
    ctx.translate(24, 0);
    ctx.scale(-1, 1);
  }
  ctx.fill(new Path2D(d));
  ctx.restore();
  if (opts.label) {
    ctx.font = '700 6.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(opts.label, 12, 16.2);
  }
  ctx.restore();
}

const BLOBS = (v: 1 | 2) => [
  { ci: 0, w: v === 2 ? 70 : 95, left: v === 2 ? -20 : -30, top: v === 2 ? -10 : -25, D: 23, tx: 18, ty: 14, sc: 1.15, a: 0.7 },
  { ci: 1, w: v === 2 ? 95 : 80, right: v === 2 ? -15 : -25, top: v === 2 ? -15 : 10, D: 29, tx: -16, ty: 18, sc: 1.1, a: 0.7 },
  { ci: 2, w: 85, left: 5, bottom: -35, D: 26, tx: 14, ty: -16, sc: 1.2, a: 0.7 },
  { ci: 3, w: 55, right: 8, bottom: 5, D: 31, tx: -20, ty: -12, sc: 0.9, a: 0.45 },
] as Array<{ ci: number; w: number; left?: number; right?: number; top?: number; bottom?: number; D: number; tx: number; ty: number; sc: number; a: number }>;

export function createScene(canvas: HTMLCanvasElement, input: SceneInput): Scene {
  const ctx = canvas.getContext('2d')!;
  const W = input.width;
  const H = input.height;
  const u = W / 100;
  const v = input.layout;
  const bv: 1 | 2 = v === 1 ? 1 : 2; // fundo: 01 usa a variante vermelha; os restantes a escura
  const typo = input.typo ?? DEFAULT_TYPO;
  const lh = typo.lineHeight / 100;
  const prem = isPremiumEffect(input.effect) && !isEditLetter(input.effect) && !isEditStar(input.effect) && !isSmartBg(input.effect) && !isSmartMove(input.effect) && !isMediaEdit(input.effect) && !isCartoon(input.effect);
  // Edit Letter redesenha o ecrã inteiro (sem capa, cabeçalho nem controlos), exatamente como a pré-visualização
  const elScenes = isEditLetter(input.effect) ? buildScenes(input.lyrics) : null;
  const starScenes = isEditStar(input.effect) ? buildStarScenes(input.lyrics) : null;
  const cartoonScenes = isCartoon(input.effect) ? buildCartoonScenes(input.lyrics) : null;
  const mediaWords = isMediaEdit(input.effect) ? buildMediaWords(input.lyrics) : null;
  const moveScenes = isSmartMove(input.effect) ? buildMoveScenes(input.lyrics) : null;
  const smartScenes = isSmartBg(input.effect) ? buildSmartScenes(input.lyrics) : null;
  const layer = document.createElement('canvas');
  layer.width = W;
  layer.height = H;
  const lctx = layer.getContext('2d')!;
  const hasFilter = 'filter' in lctx;
  const blurScale = W / 720;

  // geometria das letras
  type Region = { x: number; y: number; w: number; h: number; anchor: number; fs: number; base: string; lo: string; center: boolean };
  const WHITE = { base: '#ffffff', lo: 'rgba(255,255,255,0.55)' };
  const region: Region =
    v === 1
      ? { x: 5.5 * u, y: 20 * u, w: W - 11 * u, h: H - 42 * u, anchor: 0.2, fs: 6.2 * u, base: '#ffc9d3', lo: 'rgba(255,128,152,0.95)', center: false }
      : v === 2
        ? { x: 40 * u, y: 0, w: W - 44 * u, h: H, anchor: 0.3, fs: 3.9 * u, ...WHITE, center: false }
        : v === 3
          ? { x: 8 * u, y: 58 * u, w: W - 16 * u, h: H - 82 * u, anchor: 0.28, fs: 6.4 * u, ...WHITE, center: true }
          : { x: 8 * u, y: 14 * u, w: W - 16 * u, h: H - 30 * u, anchor: 0.4, fs: 4.2 * u, ...WHITE, center: true };
  region.fs *= typo.size / 100;
  const layouts = layoutLyrics(ctx, input.lyrics, region.w, region.fs, input.lyricFont, typo);

  function drawBackground(t: number, energy: number) {
    const [c1] = input.palette;
    ctx.fillStyle = shade(c1, bv === 1 ? 0.42 : 0.16);
    ctx.fillRect(0, 0, W, H);
    for (const b of BLOBS(bv)) {
      const size = (b.w / 100) * W;
      const x = b.left !== undefined ? (b.left / 100) * W : W - (b.right! / 100) * W - size;
      const y = b.top !== undefined ? (b.top / 100) * H : H - (b.bottom! / 100) * H - size;
      const ph = (t / b.D) % 2;
      const e = smooth(ph < 1 ? ph : 2 - ph);
      const cx = x + size / 2 + ((b.tx * e) / 100) * size;
      const cy = y + size / 2 + ((b.ty * e) / 100) * size;
      const sc = lerp(1, b.sc, e);
      const R = 0.7071 * size * sc;
      const col = input.palette[b.ci];
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
      g.addColorStop(0, rgba(col, 1));
      g.addColorStop(0.68, rgba(col, 0));
      ctx.globalAlpha = clamp(b.a + energy * (b.ci === 3 ? 0.5 : 0.6));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.globalAlpha = 1;
    if (v === 2) { // sombra lateral só no Layout 02
      const lg = ctx.createLinearGradient(0, 0, W * 0.55, 0);
      lg.addColorStop(0, 'rgba(0,0,0,0.55)');
      lg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(0, 0, W * 0.55, H);
    }
    ctx.save();
    ctx.translate(W * 0.5, H * 0.4);
    ctx.scale(W * 1.2, H * 0.9);
    const vg = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    vg.addColorStop(bv === 1 ? 0.4 : 0.45, 'rgba(0,0,0,0)');
    vg.addColorStop(1, `rgba(0,0,0,${bv === 1 ? 0.45 : 0.5})`);
    ctx.fillStyle = vg;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

  function drawLyrics(tt: number) {
    const lines = input.lyrics;
    lctx.clearRect(0, 0, W, H);
    if (!lines.length || !layouts.length) return;
    lctx.save();
    lctx.beginPath();
    lctx.rect(region.x - u, region.y, region.w + 2 * u, region.h);
    lctx.clip();

    const synced = input.synced;
    const a = synced ? activeIndex(lines, tt) : -1;
    const f = a < 0 ? -1 : a - 1 + easeOut((tt - lines[a].time) / 0.7);
    const fc = Math.max(f, 0);
    const i0 = Math.min(Math.floor(fc), layouts.length - 1);
    const i1 = Math.min(i0 + 1, layouts.length - 1);
    const topAt = lerp(layouts[i0].top, layouts[i1].top, fc - Math.floor(fc));
    const shift = region.h * region.anchor - topAt;

    lctx.textAlign = 'left';
    lctx.textBaseline = 'middle';

    for (let i = 0; i < layouts.length; i++) {
      const L = layouts[i];
      const d = i - f;
      const ad = Math.abs(d);
      if (ad > 7) continue;
      const y0 = region.y + shift + L.top;
      if (y0 > region.y + region.h + L.h || y0 + L.h < region.y - L.h) continue;

      const base1 = d < 0 ? 0.3 : 0.46;
      const opacity = ad <= 1 ? lerp(1, base1, ad) : Math.max(0.07, base1 - 0.075 * (ad - 1));
      const blur = ad <= 1 ? lerp(0, 2, ad) : Math.min(0.7 + ad * 1.3, 7);
      const scale = ad <= 1 ? lerp(1, 0.94, ad) : 0.94;
      const isActive = i === a;

      lctx.save();
      const ox = region.center ? region.x + region.w / 2 : region.x;
      lctx.translate(ox, y0 + L.h / 2);
      lctx.scale(scale, scale);
      lctx.translate(-ox, -(y0 + L.h / 2));
      // a opacidade segue a mesma curva contínua para todas as linhas (sem saltos na troca de linha)
      lctx.globalAlpha = opacity;
      lctx.filter = hasFilter && blur > 0.05 ? `blur(${(blur * blurScale).toFixed(2)}px)` : 'none';
      lctx.font = `400 ${L.size}px ${input.lyricFont}`;
      setLS(lctx, (typo.spacing / 100) * L.size);
      const rowX = (row: string) => (region.center ? region.x + (region.w - lctx.measureText(row).width) / 2 : region.x);

      if (isActive && !L.gap) {
        const line = lines[i];
        const words = wordsFor(line);
        const spaceW = lctx.measureText(' ').width;
        let wi = 0;
        L.rows.forEach((row, r) => {
          const yy = y0 + 0.32 * L.size + (r + 0.5) * L.size * lh;
          let x = rowX(row);
          for (const w of row.split(' ')) {
            const ww = lctx.measureText(w).width;
            const wd = words?.[wi++];
            const wp = wd ? wordProgress(wd, tt) : 0;
            const sung = wp > 0 && wp < 1;
            let g: CanvasGradient | string;
            if (wp <= 0) g = region.lo;
            else if (wp >= 1) g = '#fff';
            else if (input.effect === 'fluid') {
              // Fluid: frente suave de largura FIXA (em px) que atravessa a palavra ao ritmo da voz.
              const F = 0.9 * L.size;
              const gg = lctx.createLinearGradient(x - F, 0, x + ww, 0);
              const f1 = Math.min(1, wp + F / (ww + F));
              gg.addColorStop(0, '#fff');
              gg.addColorStop(wp, '#fff');
              gg.addColorStop(f1, region.lo);
              gg.addColorStop(1, region.lo);
              g = gg;
            } else {
              // Normal e Soft: frente suave proporcional à palavra (igual ao CSS)
              const gg = lctx.createLinearGradient(x, 0, x + Math.max(1, ww), 0);
              gg.addColorStop(0, '#fff');
              gg.addColorStop(clamp(wp * 1.25 - 0.25), '#fff');
              gg.addColorStop(clamp(wp * 1.25), region.lo);
              gg.addColorStop(1, region.lo);
              g = gg;
            }
            const soft = input.effect === 'soft';
            lctx.save();
            if (sung && soft) {
              lctx.shadowColor = 'rgba(255,255,255,0.55)';
              lctx.shadowBlur = L.size * 0.28;
            }
            if (prem) {
              // efeitos VIP: mesma função que o CSS (shared/style.ts wordFx)
              const fx = wordFx(input.effect, wp);
              const cx = x + ww / 2;
              lctx.translate(0, fx.dy * L.size);
              lctx.translate(cx, yy);
              lctx.scale(fx.scale, fx.scale);
              lctx.translate(-cx, -yy);
              lctx.globalAlpha *= fx.alpha;
              if (fx.glow > 0.01) {
                lctx.shadowColor = `rgba(255,255,255,${fx.glow})`;
                lctx.shadowBlur = L.size * 0.28;
              }
            }
            lctx.fillStyle = g;
            lctx.fillText(w, x, yy - (sung && soft ? L.size * 0.07 : 0));
            lctx.restore();
            x += ww + spaceW;
          }
        });
      } else {
        lctx.fillStyle = mixHex(region.base, '#fff', 1 - clamp(ad)); // cor acompanha a transição (sem salto)
        L.rows.forEach((row, r) => {
          lctx.fillText(row, rowX(row), y0 + 0.32 * L.size + (r + 0.5) * L.size * lh);
        });
      }
      lctx.restore();
    }
    lctx.restore();

    // máscara de esbatimento no topo e na base
    lctx.save();
    lctx.globalCompositeOperation = 'destination-in';
    const mg = lctx.createLinearGradient(0, region.y, 0, region.y + region.h);
    mg.addColorStop(0, 'rgba(0,0,0,0)');
    mg.addColorStop(0.12, '#000');
    mg.addColorStop(0.8, '#000');
    mg.addColorStop(1, 'rgba(0,0,0,0)');
    lctx.fillStyle = mg;
    lctx.fillRect(0, region.y, W, region.h);
    lctx.restore();
    ctx.drawImage(layer, 0, 0);
  }

  interface Ctl { x0: number; x1: number; seekY: number; rowY: number; volY: number; seekFont: number; barH: number; thumb: number; sz: number; play: number; gap: number; volIcon: number; volBar: number; align: 'left' | 'center' }

  function drawControls(t: number, c: Ctl) {
    ctx.save();
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#fff';
    // progresso
    ctx.font = `500 ${c.seekFont}px ${UI}`;
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = 0.7;
    const left = fmt(t);
    const right = `-${fmt(input.trackDuration - t)}`;
    ctx.textAlign = 'left';
    ctx.fillText(left, c.x0, c.seekY);
    ctx.textAlign = 'right';
    ctx.fillText(right, c.x1, c.seekY);
    const bx0 = c.x0 + ctx.measureText(left).width + 2 * u;
    const bx1 = c.x1 - ctx.measureText(right).width - 2 * u;
    ctx.globalAlpha = 1;
    const frac = input.trackDuration ? clamp(t / input.trackDuration) : 0;
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    roundRect(ctx, bx0, c.seekY - c.barH / 2, bx1 - bx0, c.barH, c.barH / 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    roundRect(ctx, bx0, c.seekY - c.barH / 2, Math.max(c.barH, (bx1 - bx0) * frac), c.barH, c.barH / 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(bx0 + (bx1 - bx0) * frac, c.seekY, c.thumb / 2, 0, Math.PI * 2);
    ctx.fill();

    // transporte
    const items = [
      { d: ICONS.prev, s: c.sz },
      { d: ICONS.back, s: c.sz, label: '10' },
      { d: ICONS.pause, s: c.play },
      { d: ICONS.back, s: c.sz, label: '10', flip: true },
      { d: ICONS.next, s: c.sz },
    ];
    const total = items.reduce((s, i) => s + i.s, 0) + c.gap * (items.length - 1);
    let x = c.align === 'left' ? c.x0 : (c.x0 + c.x1) / 2 - total / 2;
    for (const it of items) {
      drawIcon(ctx, it.d, x + it.s / 2, c.rowY, it.s, { flip: it.flip, label: it.label });
      x += it.s + c.gap;
    }

    // volume
    ctx.globalAlpha = 0.85;
    const vTotal = c.volIcon + 1.6 * u + c.volBar;
    const vx = c.align === 'left' ? c.x1 - vTotal : (c.x0 + c.x1) / 2 - vTotal / 2;
    drawIcon(ctx, ICONS.volume, vx + c.volIcon / 2, c.volY, c.volIcon);
    const bx = vx + c.volIcon + 1.6 * u;
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    roundRect(ctx, bx, c.volY - c.barH / 2, c.volBar, c.barH, c.barH / 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    roundRect(ctx, bx, c.volY - c.barH / 2, Math.max(c.barH, c.volBar * input.volume), c.barH, c.barH / 2);
    ctx.fill();
    ctx.restore();
  }

  function drawLayout1(t: number, tt: number) {
    // cabeçalho
    drawCover(ctx, input.cover, input.logo, 5.5 * u, 5 * u, 13 * u, 1.6 * u, [0.6 * u, 2 * u, 0.35]);
    const tx = 21.7 * u;
    const maxW = W - tx - 5.5 * u;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${3.4 * u}px ${UI}`;
    ctx.fillStyle = '#fff';
    ctx.fillText(ellipsis(ctx, input.title, maxW), tx, 9.6 * u);
    ctx.font = `500 ${3 * u}px ${UI}`;
    ctx.fillStyle = 'rgba(255,190,200,0.8)';
    ctx.fillText(ellipsis(ctx, input.artist, maxW), tx, 13.6 * u);

    drawLyrics(tt);

    if (input.showControls) {
      const g = ctx.createLinearGradient(0, H - 21.1 * u, 0, H);
      g.addColorStop(0, 'rgba(60,0,8,0)');
      g.addColorStop(1, 'rgba(60,0,8,0.55)');
      ctx.fillStyle = g;
      ctx.fillRect(0, H - 21.1 * u, W, 21.1 * u);
      drawControls(t, {
        x0: 6 * u, x1: W - 6 * u, seekY: H - 12.9 * u, rowY: H - 6.8 * u, volY: H - 6.8 * u,
        seekFont: 1.9 * u, barH: Math.max(4, 0.7 * u), thumb: 1.7 * u, sz: 4.6 * u, play: 6.6 * u, gap: 3.4 * u,
        volIcon: 3.2 * u, volBar: 20 * u, align: 'left',
      });
    }
  }

  function drawLayout2(t: number, tt: number) {
    const s = 38 * u - 6.5 * u;
    const x0 = 4.5 * u;
    const stack = s + 2.4 * u + 5.125 * u + 2.4 * u + 10.3 * u;
    const y = (H - stack) / 2;
    drawCover(ctx, input.cover, input.logo, x0, y, s, 1 * u, [1.4 * u, 4 * u, 0.5]);

    const my = y + s + 2.4 * u;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${2.2 * u}px ${UI}`;
    ctx.fillStyle = '#fff';
    ctx.fillText(ellipsis(ctx, input.title, s), x0, my + 1.375 * u);
    ctx.font = `500 ${1.9 * u}px ${UI}`;
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText(ellipsis(ctx, input.artist, s), x0, my + 2.75 * u + 1.19 * u);

    if (input.showControls) {
      const cy = my + 5.125 * u + 2.4 * u;
      drawControls(t, {
        x0, x1: x0 + s, seekY: cy + 0.8 * u, rowY: cy + 1.6 * u + 1.2 * u + 2 * u, volY: cy + 1.6 * u + 1.2 * u + 4 * u + 1.2 * u + 1.15 * u,
        seekFont: 1.25 * u, barH: Math.max(3, 0.7 * u), thumb: 1.2 * u, sz: 2.8 * u, play: 4 * u, gap: 2.6 * u,
        volIcon: 1.9 * u, volBar: 12 * u, align: 'center',
      });
    }
    drawLyrics(tt);
  }

  /** LAYOUT 03 — vertical 9:16: capa ao centro no topo, letras centradas, controlos em baixo. */
  function drawLayout3(t: number, tt: number) {
    const s = 36 * u;
    drawCover(ctx, input.cover, input.logo, (W - s) / 2, 8 * u, s, 2 * u, [1.4 * u, 4 * u, 0.5]);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${4.8 * u}px ${UI}`;
    ctx.fillStyle = '#fff';
    ctx.fillText(ellipsis(ctx, input.title, W - 16 * u), W / 2, 48.5 * u);
    ctx.font = `500 ${3.8 * u}px ${UI}`;
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText(ellipsis(ctx, input.artist, W - 16 * u), W / 2, 53.8 * u);
    drawLyrics(tt);
    if (input.showControls) {
      drawControls(t, {
        x0: 8 * u, x1: W - 8 * u, seekY: H - 19 * u, rowY: H - 11 * u, volY: H - 4.2 * u,
        seekFont: 2.4 * u, barH: Math.max(4, 0.8 * u), thumb: 2.2 * u, sz: 6 * u, play: 8.4 * u, gap: 5 * u,
        volIcon: 4 * u, volBar: 26 * u, align: 'center',
      });
    }
  }

  /** LAYOUT 04 — "Palco" 16:9: cabeçalho pequeno, letras centradas, barra de controlos em baixo. */
  function drawLayout4(t: number, tt: number) {
    drawCover(ctx, input.cover, input.logo, 5 * u, 4 * u, 9 * u, 1.2 * u, [0.5 * u, 1.6 * u, 0.4]);
    const tx = 16 * u;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${2.6 * u}px ${UI}`;
    ctx.fillStyle = '#fff';
    ctx.fillText(ellipsis(ctx, input.title, W - tx - 5 * u), tx, 7.2 * u);
    ctx.font = `500 ${2.1 * u}px ${UI}`;
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText(ellipsis(ctx, input.artist, W - tx - 5 * u), tx, 10.6 * u);
    drawLyrics(tt);
    if (input.showControls) {
      const g = ctx.createLinearGradient(0, H - 16 * u, 0, H);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,0.5)');
      ctx.fillStyle = g;
      ctx.fillRect(0, H - 16 * u, W, 16 * u);
      drawControls(t, {
        x0: 6 * u, x1: W - 6 * u, seekY: H - 9.6 * u, rowY: H - 4.4 * u, volY: H - 4.4 * u,
        seekFont: 1.3 * u, barH: Math.max(3, 0.5 * u), thumb: 1.1 * u, sz: 2.6 * u, play: 3.6 * u, gap: 2.4 * u,
        volIcon: 1.8 * u, volBar: 12 * u, align: 'left',
      });
    }
  }

  return {
    draw(t: number, energy: number) {
      ctx.clearRect(0, 0, W, H);
      if (cartoonScenes) {
        drawCartoon(ctx, W, H, t + input.offset, cartoonScenes, { font: input.lyricFont, typo, title: input.title, artist: input.artist, energy });
        return;
      }
      if (mediaWords) {
        drawMediaEdit(ctx, W, H, t + input.offset, mediaWords, { font: input.lyricFont, typo, title: input.title, artist: input.artist, cover: input.cover });
        return;
      }
      if (moveScenes) {
        drawSmartMove(ctx, W, H, t + input.offset, moveScenes, { font: input.lyricFont, typo, title: input.title, artist: input.artist });
        return;
      }
      if (smartScenes) {
        drawSmartBg(ctx, W, H, t + input.offset, smartScenes, { font: input.lyricFont, typo, title: input.title, artist: input.artist });
        return;
      }
      if (starScenes) {
        drawEditStar(ctx, W, H, t + input.offset, starScenes, { font: input.lyricFont, typo, title: input.title, artist: input.artist });
        return;
      }
      if (elScenes) {
        drawEditLetter(ctx, W, H, t + input.offset, elScenes, { font: input.lyricFont, typo, title: input.title, artist: input.artist });
        return;
      }
      drawBackground(t, energy);
      const tt = t + input.offset;
      if (v === 1) drawLayout1(t, tt);
      else if (v === 2) drawLayout2(t, tt);
      else if (v === 3) drawLayout3(t, tt);
      else drawLayout4(t, tt);
    },
  };
}
