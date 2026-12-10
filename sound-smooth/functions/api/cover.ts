/// <reference types="@cloudflare/workers-types" />
// Cloudflare Pages Function: GET /api/cover?url=...
// Serve a capa a partir do mesmo domínio para o canvas poder ler os pixels (extração de cores).
// Só aceita imagens alojadas em *.mzstatic.com (CDN das capas do iTunes).

export const onRequestGet: PagesFunction = async ({ request }) => {
  const target = new URL(request.url).searchParams.get('url') ?? '';
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return new Response('url inválido', { status: 400 });
  }
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.mzstatic.com')) {
    return new Response('origem não permitida', { status: 403 });
  }
  const upstream = await fetch(url.toString());
  const type = upstream.headers.get('content-type') ?? '';
  if (!upstream.ok || !type.startsWith('image/')) return new Response('não encontrado', { status: 404 });
  return new Response(upstream.body, {
    headers: { 'content-type': type, 'cache-control': 'public, max-age=604800' },
  });
};
