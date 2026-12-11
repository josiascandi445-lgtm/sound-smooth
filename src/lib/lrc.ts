import type { LyricLine, WordTiming } from '../types';

const STAMP = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;
const HAS_STAMP = /\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/;
const WORD_TAG = /<(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)>/g;
const HAS_WORD_TAG = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/;

export const hasTimestamps = (text: string) => HAS_STAMP.test(text);
export const hasWordTimestamps = (text: string) => HAS_WORD_TAG.test(text);

const toSeconds = (m: string, s: string) => parseInt(m, 10) * 60 + parseFloat(s.replace(':', '.'));

interface Token { text: string; start: number; end: number }

/** Lê "enhanced LRC": `<mm:ss.xx>texto`. Uma marca sem texto fecha a palavra anterior. */
function parseWordTokens(body: string, offset: number): Token[] {
  const tokens: Token[] = [];
  const matches = [...body.matchAll(WORD_TAG)];
  matches.forEach((m, i) => {
    const start = Math.max(0, toSeconds(m[1], m[2]) - offset);
    const from = (m.index ?? 0) + m[0].length;
    const to = matches[i + 1]?.index ?? body.length;
    const text = body.slice(from, to);
    if (!text.trim()) {
      const prev = tokens[tokens.length - 1];
      if (prev) prev.end = start; // marca de fim
      return;
    }
    tokens.push({ text, start, end: -1 });
  });
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].end < 0) tokens[i].end = tokens[i + 1]?.start ?? -1;
  }
  return tokens;
}

/** Junta pedaços (sílabas) em palavras separadas por espaço, preservando início e fim reais. */
function tokensToWords(tokens: Token[]): WordTiming[] {
  const words: WordTiming[] = [];
  let cur: WordTiming | null = null;
  const flush = () => { if (cur) { words.push(cur); cur = null; } };
  for (const t of tokens) {
    const parts = t.text.split(/(\s+)/).filter((x) => x !== '');
    const pieces = parts.filter((x) => !/^\s+$/.test(x));
    if (!pieces.length) continue;
    // Texto com várias palavras dentro de um só marcador: reparte o intervalo em partes iguais.
    const span = t.end > t.start ? (t.end - t.start) / pieces.length : 0;
    let pi = 0;
    for (const part of parts) {
      if (/^\s+$/.test(part)) { flush(); continue; }
      const s = t.start + span * pi;
      const e = span ? t.start + span * (pi + 1) : t.end;
      pi++;
      if (!cur) cur = { text: part, start: s, end: e, quality: 'exact' };
      else { cur.text += part; cur.end = e; }
    }
    if (/\s$/.test(t.text)) flush();
  }
  flush();
  return words;
}

export function parseLrc(text: string): LyricLine[] {
  const out: LyricLine[] = [];
  let offset = 0;
  for (const raw of text.split(/\r?\n/)) {
    const off = raw.match(/^\[offset:\s*([+-]?\d+)\]/i);
    if (off) {
      offset = parseInt(off[1], 10) / 1000;
      continue;
    }
    const stamps = [...raw.matchAll(STAMP)];
    if (!stamps.length) continue;
    const body = raw.replace(STAMP, '');
    const lyric = body.replace(WORD_TAG, '').replace(/\s+/g, ' ').trim();
    const words =
      stamps.length === 1 && HAS_WORD_TAG.test(body) && lyric ? tokensToWords(parseWordTokens(body, offset)) : null;
    for (const s of stamps) {
      const t = Math.max(0, toSeconds(s[1], s[2]) - offset);
      out.push({ time: t, text: lyric, ...(words && words.length ? { words: words.map((w) => ({ ...w })) } : {}) });
    }
  }
  out.sort((a, b) => a.time - b.time);
  // Fecha palavras sem fim: fim = início da linha seguinte (no máximo 4 s depois da última palavra começar).
  out.forEach((line, i) => {
    if (!line.words) return;
    const next = out[i + 1]?.time;
    const last = line.words[line.words.length - 1];
    if (last.end < 0 || last.end <= last.start) {
      last.end = next !== undefined && next > last.start ? Math.min(next, last.start + 4) : last.start + 1;
    }
    for (let k = 0; k < line.words.length - 1; k++) {
      const w = line.words[k];
      if (w.end < 0 || w.end <= w.start) w.end = line.words[k + 1].start;
    }
    // Só mantém os tempos se o texto e as palavras coincidirem; senão volta a ser linha simples.
    if (line.words.map((w) => w.text).join(' ') !== line.text) delete line.words;
  });
  return out;
}

export function plainToLines(text: string): LyricLine[] {
  return text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((t) => ({ time: -1, text: t }));
}

/** Índice da última linha cujo tempo já passou (-1 antes da primeira). */
export function activeIndex(lines: LyricLine[], t: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].time <= t) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}
