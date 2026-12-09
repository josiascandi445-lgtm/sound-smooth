import { parseBlob, selectCover } from 'music-metadata';
import type { LyricLine } from '../types';
import { hasTimestamps, parseLrc, plainToLines } from './lrc';

export interface Tags {
  title?: string;
  artist?: string;
  album?: string;
  duration?: number;
  cover?: Blob;
  lyrics?: LyricLine[];
  synced?: boolean;
}

/** Lê ID3 (mp3), atoms (m4a/aac), Vorbis (flac/ogg/opus) e RIFF (wav): título, artista, álbum, capa e letra embutidas. */
export async function readTags(file: File): Promise<Tags> {
  try {
    const meta = await parseBlob(file, { skipPostHeaders: true });
    const c = meta.common;
    const out: Tags = {
      title: c.title?.trim() || undefined,
      artist: (c.artist ?? c.albumartist)?.trim() || undefined,
      album: c.album?.trim() || undefined,
      duration: meta.format.duration,
    };

    const pic = selectCover(c.picture);
    if (pic) out.cover = new Blob([pic.data as BlobPart], { type: pic.format || 'image/jpeg' });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const raw: any = (c as any).lyrics?.[0];
    if (raw) {
      if (typeof raw === 'string') {
        applyText(out, raw);
      } else if (Array.isArray(raw.syncText) && raw.syncText.length) {
        const lines = raw.syncText
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .filter((l: any) => typeof l.timestamp === 'number')
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .map((l: any) => ({ time: l.timestamp / 1000, text: String(l.text ?? '').trim() }));
        if (lines.length) {
          out.lyrics = lines;
          out.synced = true;
        }
      } else if (raw.text) {
        applyText(out, String(raw.text));
      }
    }
    return out;
  } catch {
    return {};
  }
}

function applyText(out: Tags, text: string) {
  if (hasTimestamps(text)) {
    const lines = parseLrc(text);
    if (lines.length) {
      out.lyrics = lines;
      out.synced = true;
      return;
    }
  }
  const plain = plainToLines(text);
  if (plain.length) {
    out.lyrics = plain;
    out.synced = false;
  }
}
