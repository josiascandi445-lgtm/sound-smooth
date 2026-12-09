/** Formatos de áudio aceites no upload e os tipos MIME usados para validar com o browser. */
const FORMATS: Record<string, string[]> = {
  mp3: ['audio/mpeg', 'audio/mp3'],
  m4a: ['audio/mp4', 'audio/x-m4a', 'audio/mp4; codecs="mp4a.40.2"'],
  aac: ['audio/aac', 'audio/aac; codecs="mp4a.40.2"'],
  wav: ['audio/wav', 'audio/x-wav', 'audio/wave'],
  flac: ['audio/flac', 'audio/x-flac'],
  ogg: ['audio/ogg; codecs="vorbis"', 'audio/ogg; codecs="opus"', 'audio/ogg'],
  oga: ['audio/ogg; codecs="vorbis"', 'audio/ogg'],
  opus: ['audio/ogg; codecs="opus"', 'audio/opus'],
  webm: ['audio/webm; codecs="opus"', 'audio/webm'],
  weba: ['audio/webm; codecs="opus"', 'audio/webm'],
};

export const SUPPORTED_EXTENSIONS = Object.keys(FORMATS);

/** Valor para o atributo `accept` do input de ficheiros (extensões + audio/* para iOS/Android). */
export const ACCEPT = SUPPORTED_EXTENSIONS.map((e) => `.${e}`).join(',') + ',audio/*';

export const FORMAT_LABEL = 'MP3, M4A, AAC, WAV, FLAC, OGG, OPUS, WEBM';

export type FileCheck = { ok: true } | { ok: false; reason: string };

let probe: HTMLAudioElement | null = null;
const canPlay = (mimes: string[]) => {
  probe ??= document.createElement('audio');
  return mimes.some((m) => probe!.canPlayType(m) !== '');
};

export function checkFile(file: File): FileCheck {
  const ext = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : '';
  const known = FORMATS[ext];

  if (!known) {
    if (file.type.startsWith('audio/') && canPlay([file.type])) return { ok: true };
    return {
      ok: false,
      reason: `"${file.name}": formato${ext ? ` .${ext}` : ''} não suportado. Use ${FORMAT_LABEL}.`,
    };
  }
  if (file.size === 0) return { ok: false, reason: `"${file.name}": o ficheiro está vazio.` };
  if (!canPlay(known)) {
    return {
      ok: false,
      reason: `"${file.name}": este browser não reproduz .${ext}. Converta para MP3 ou M4A, ou abra noutro browser.`,
    };
  }
  return { ok: true };
}

export function guessFromFilename(name: string): { title: string; artist: string } {
  const base = name
    .replace(/\.[^.]+$/, '')
    .replace(/_+/g, ' ')
    .replace(/^\d{1,3}[\s.)-]+(?=\D)/, '')
    .trim();
  const m = base.match(/^(.+?)\s+-\s+(.+)$/);
  if (m) return { artist: m[1].trim(), title: m[2].trim() };
  return { title: base || 'Sem título', artist: '' };
}
