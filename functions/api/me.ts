/// <reference types="@cloudflare/workers-types" />
// GET /api/me — contrato de sessão usado pelo frontend (src/saas/session.ts).
// Sem Supabase configurado, ou sem sessão, devolve sempre anónimo + FREE (mantém a versão atual a funcionar).
import { buildEntitlements } from '../../shared/entitlements';
import { loadAccount } from '../_lib/account';
import type { Env } from '../_lib/env';

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const account = await loadAccount(request, env);
  if (!account) return json({ user: null, entitlements: buildEntitlements('free'), subscription: null });
  return json({ user: account.user, entitlements: account.entitlements, subscription: account.subscription });
};
