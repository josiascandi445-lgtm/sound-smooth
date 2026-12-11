/**
 * Origem/qualidade de um tempo:
 * - exact: veio de um ficheiro/fonte com tempos por palavra (enhanced LRC)
 * - estimated: distribuído localmente dentro da linha (NÃO é medição)
 * - manual: definido ou corrigido pelo utilizador
 */
export type SyncQuality = 'exact' | 'estimated' | 'manual';

export interface WordTiming {
  text: string;
  /** segundos, no tempo da letra (antes do ajuste global `offset`) */
  start: number;
  end: number;
  quality: SyncQuality;
}

export interface LyricLine {
  /** segundos; -1 quando a letra não está sincronizada */
  time: number;
  text: string;
  /** tempos por palavra; só existe em linhas sincronizadas com texto */
  words?: WordTiming[];
}

export type LyricsSource = 'file' | 'lrclib' | 'manual' | 'none';

export interface Track {
  id: string;
  file: File;
  url: string;
  title: string;
  artist: string;
  album: string;
  /** true quando título/artista vieram das etiquetas do ficheiro */
  tagged: boolean;
  duration: number;
  cover: string | null;
  palette: string[];
  lyrics: LyricLine[];
  synced: boolean;
  lyricsSource: LyricsSource;
  /** ajuste fino da sincronização, em segundos (positivo = letra mais cedo) */
  offset: number;
  lookup: 'idle' | 'loading' | 'done' | 'unavailable';
  error?: string;
}
