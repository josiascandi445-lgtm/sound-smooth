/// <reference types="@cloudflare/workers-types" />
// GET /api/me — contrato de sessão usado pelo frontend (src/saas/session.ts).
// Ainda sem autenticação: devolve sempre anónimo + plano free.
// Futuro: validar o token (Clerk/Supabase/Cloudflare Access), ler o plano da base de dados (D1) e devolver { user, plan }.

export const onRequestGet: PagesFunction = async () =>
  new Response(JSON.stringify({ user: null, plan: 'free' }), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
