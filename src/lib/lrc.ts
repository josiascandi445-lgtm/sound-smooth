import type { LyricLine } from '../types';

const STAMP = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;
const HAS_STAMP = /\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/;

export const hasTimestamps = (text: string) => HAS_STAMP.test(text);

export function parseLrc(text: string): LyricLine[] {
  const out: LyricLine[] = [];
  let offset = 0;
  for (const raw of text.split(/\r?\n/)) {
    const off = raw.match(/^\[offset:\s*(-?\d+)\]/i);
    if (off) {
      offset = parseInt(off[1], 10) / 1000;
      continue;
    }
    const stamps = [...raw.matchAll(STAMP)];
    if (!stamps.length) continue;
    const lyric = raw
      .replace(STAMP, '')
      .replace(/<\d+:\d+(?:[.:]\d+)?>/g, '')
      .trim();
    for (const s of stamps) {
      const t = parseInt(s[1], 10) * 60 + parseFloat(s[2].replace(':', '.')) - offset;
      out.push({ time: Math.max(0, t), text: lyric });
    }
  }
  return out.sort((a, b) => a.time - b.time);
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
