/// <reference types="@cloudflare/workers-types" />
// Cloudflare Pages Function: GET /api/lookup
// Letras (LRCLIB) e capas (iTunes Search). Ambos são públicos e não exigem chave.
// Se vier a usar um serviço com chave, guarde-a em variáveis de ambiente da Cloudflare (env.X), nunca no frontend.

interface LrcLibItem {
  trackName: string;
  artistName: string;
  albumName: string;
  duration: number;
  instrumental?: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
}

const HEADERS = { 'User-Agent': 'SoundSmooth/0.1 (https://github.com/bugshopapps/sound-smooth)' };

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=86400' },
  });

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url, { headers: HEADERS });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

export const onRequestGet: PagesFunction = async ({ request }) => {
  const u = new URL(request.url);
  const title = (u.searchParams.get('title') ?? '').trim();
  const artist = (u.searchParams.get('artist') ?? '').trim();
  const album = (u.searchParams.get('album') ?? '').trim();
  const duration = Number(u.searchParams.get('duration')) || 0;
  const fromFilename = u.searchParams.get('fromFilename') === '1';
  if (!title) return json({ error: 'title é obrigatório' }, 400);

  // 1) Letra
  let lrc: LrcLibItem | null = null;
  if (artist && !fromFilename) {
    const p = new URLSearchParams({ track_name: title, artist_name: artist });
    if (album) p.set('album_name', album);
    if (duration) p.set('duration', String(duration));
    lrc = await getJson<LrcLibItem>(`https://lrclib.net/api/get?${p}`);
  }
  if (!lrc) {
    const p = new URLSearchParams(
      fromFilename || !artist ? { q: `${artist} ${title}`.trim() } : { track_name: title, artist_name: artist },
    );
    const list = (await getJson<LrcLibItem[]>(`https://lrclib.net/api/search?${p}`)) ?? [];
    const score = (i: LrcLibItem) =>
      (i.syncedLyrics ? 2 : 0) + (duration && Math.abs(i.duration - duration) <= 3 ? 2 : 0);
    lrc = list.filter((i) => !i.instrumental).sort((a, b) => score(b) - score(a))[0] ?? null;
  }

  // 2) Capa
  let coverUrl: string | null = null;
  const term = `${lrc?.artistName ?? artist} ${lrc?.trackName ?? title}`.trim();
  const it = await getJson<{ results: { artworkUrl100?: string; collectionName?: string }[] }>(
    `https://itunes.apple.com/search?media=music&entity=song&limit=5&term=${encodeURIComponent(term)}`,
  );
  const hits = it?.results ?? [];
  const best = (album && hits.find((h) => h.collectionName?.toLowerCase().includes(album.toLowerCase()))) || hits[0];
  if (best?.artworkUrl100) coverUrl = best.artworkUrl100.replace(/\/\d+x\d+bb\./, '/1000x1000bb.');

  return json({
    title: lrc?.trackName,
    artist: lrc?.artistName,
    album: lrc?.albumName,
    syncedLyrics: lrc?.syncedLyrics ?? null,
    plainLyrics: lrc?.plainLyrics ?? null,
    coverUrl,
  });
};
