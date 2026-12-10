/**
 * Integrações externas (letras, capas). Tudo passa por Cloudflare Functions em /api/*,
 * por isso nenhuma chave de API é exposta no frontend.
 */
export interface LookupResult {
  title?: string;
  artist?: string;
  album?: string;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
  coverUrl?: string | null;
}

export interface LookupQuery {
  title: string;
  artist: string;
  album: string;
  duration?: number;
  fromFilename: boolean;
}

/** Devolve null quando a função /api/lookup não está disponível (ex.: `npm run dev` sem Cloudflare). */
export async function lookupTrack(q: LookupQuery): Promise<LookupResult | null> {
  try {
    const params = new URLSearchParams({ title: q.title, artist: q.artist, album: q.album });
    if (q.duration) params.set('duration', String(Math.round(q.duration)));
    if (q.fromFilename) params.set('fromFilename', '1');
    const r = await fetch(`/api/lookup?${params}`, { headers: { accept: 'application/json' } });
    if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) return null;
    return (await r.json()) as LookupResult;
  } catch {
    return null;
  }
}

export async function fetchCover(url: string): Promise<string | null> {
  try {
    const r = await fetch(`/api/cover?url=${encodeURIComponent(url)}`);
    if (!r.ok) return null;
    const blob = await r.blob();
    return blob.type.startsWith('image/') ? URL.createObjectURL(blob) : null;
  } catch {
    return null;
  }
}
