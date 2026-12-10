export interface LyricLine {
  /** segundos; -1 quando a letra não está sincronizada */
  time: number;
  text: string;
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
