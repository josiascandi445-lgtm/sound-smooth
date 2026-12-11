import type { LyricLine, SyncQuality, WordTiming } from '../types';
import { countSyllables } from './syllables';

/**
 * Sincronização por palavra, 100% local e sem IA.
 *
 * Importante: sem tempos por palavra na fonte, estes tempos são uma ESTIMATIVA
 * (qualidade 'estimated'), repartida por sílabas e pontuação, e não uma medição do canto.
 * A interface deve mostrá-los como estimativa e permitir correção manual.
 */

const SYLLABLE_SECONDS = 0.3; // ritmo médio assumido de canto, só para decidir se há pausa depois da linha
const PAUSE_SOFT = 0.6; // vírgula, ponto e vírgula, dois pontos (em "sílabas")
const PAUSE_HARD = 1.0; // ponto final, exclamação, interrogação, reticências
const LAST_LINE_WINDOW = 4;
const MIN_WINDOW = 0.5;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

export const splitWords = (text: string) => text.split(/\s+/).filter(Boolean);

function pauseAfter(word: string): number {
  if (/[.!?…]+["'”)»]*$/.test(word)) return PAUSE_HARD;
  if (/[,;:–—]+["'”)»]*$/.test(word)) return PAUSE_SOFT;
  return 0;
}

/** Distribui as palavras de uma linha por uma janela, por sílabas e pausas de pontuação (não por letras). */
export function estimateWords(text: string, start: number, windowEnd: number): WordTiming[] {
  const tokens = splitWords(text);
  if (!tokens.length) return [];
  const gap = Math.max(MIN_WINDOW, windowEnd - start);
  const syll = tokens.map(countSyllables);
  const pauses = tokens.map((w, i) => (i < tokens.length - 1 ? pauseAfter(w) : 0));
  const units = syll.reduce((a, b) => a + b, 0) + pauses.reduce((a, b) => a + b, 0);

  // Se a janela é muito maior do que o canto provável, assume pausa no fim (não arrasta pelo instrumental).
  const natural = units * SYLLABLE_SECONDS + 0.25;
  const sung = gap <= natural * 1.5 ? gap * 0.96 : natural * 1.5;
  const unit = sung / units;

  let cursor = start;
  return tokens.map((w, i) => {
    const s = cursor;
    const e = s + syll[i] * unit;
    cursor = e + pauses[i] * unit;
    return { text: w, start: s, end: e, quality: 'estimated' as SyncQuality };
  });
}

/** Palavras da linha, mas só se coincidirem com o texto (evita desencontros entre texto e tempos). */
export function wordsFor(line: LyricLine): WordTiming[] | null {
  if (!line.words?.length) return null;
  const tokens = splitWords(line.text);
  if (tokens.length !== line.words.length) return null;
  return line.words;
}

/** Garante tempos por palavra em todas as linhas sincronizadas com texto. Mantém os existentes (exatos ou manuais). */
export function withWordTimings(lines: LyricLine[], synced: boolean): LyricLine[] {
  if (!synced) return lines;
  return lines.map((line, i) => {
    if (!line.text || wordsFor(line)) return line;
    const next = lines[i + 1]?.time;
    const windowEnd = next !== undefined && next > line.time ? next : line.time + LAST_LINE_WINDOW;
    return { ...line, words: estimateWords(line.text, line.time, windowEnd) };
  });
}

/** Progresso 0..1 do preenchimento de uma palavra no instante t (tempo da letra). */
export function wordProgress(w: WordTiming, t: number): number {
  if (t <= w.start) return 0;
  if (t >= w.end) return 1;
  return clamp((t - w.start) / Math.max(0.05, w.end - w.start));
}

export type LyricsQuality = 'none' | 'exact' | 'mixed' | 'estimated' | 'manual';

/** Resumo da origem dos tempos, para a interface dizer a verdade ao utilizador. */
export function lyricsQuality(lines: LyricLine[]): LyricsQuality {
  const counts: Record<SyncQuality, number> = { exact: 0, estimated: 0, manual: 0 };
  for (const l of lines) for (const w of wordsFor(l) ?? []) counts[w.quality]++;
  const kinds = (Object.keys(counts) as SyncQuality[]).filter((k) => counts[k] > 0);
  if (!kinds.length) return 'none';
  if (kinds.length === 1) return kinds[0];
  return 'mixed';
}

export interface WordPatch { start?: number; end?: number }

/** Edita o início e/ou o fim de uma palavra (VIP). Marca-a como manual e mantém início < fim. */
export function setWordTime(lines: LyricLine[], lineIndex: number, wordIndex: number, patch: WordPatch): LyricLine[] {
  const line = lines[lineIndex];
  const words = line && wordsFor(line);
  if (!line || !words || !words[wordIndex]) return lines;
  const w = words[wordIndex];
  let start = patch.start ?? w.start;
  let end = patch.end ?? w.end;
  start = Math.max(0, start);
  if (end < start + 0.05) {
    if (patch.start !== undefined && patch.end === undefined) end = start + 0.05; // empurrou o início
    else start = Math.max(0, end - 0.05);
  }
  const nextWords = words.map((x, i) => (i === wordIndex ? { ...x, start, end, quality: 'manual' as SyncQuality } : x));
  // O primeiro início de palavra move a linha, para a linha ativar quando a primeira palavra começa.
  const time = wordIndex === 0 ? start : line.time;
  return lines.map((l, i) => (i === lineIndex ? { ...l, time, words: nextWords } : l));
}

/** Volta a estimar os tempos de uma linha (descarta correções manuais dessa linha). */
export function resetLineEstimate(lines: LyricLine[], lineIndex: number): LyricLine[] {
  const line = lines[lineIndex];
  if (!line || !line.text) return lines;
  const next = lines[lineIndex + 1]?.time;
  const windowEnd = next !== undefined && next > line.time ? next : line.time + LAST_LINE_WINDOW;
  return lines.map((l, i) => (i === lineIndex ? { ...l, words: estimateWords(l.text, l.time, windowEnd) } : l));
}
