/// <reference types="@cloudflare/workers-types" />
// GET /api/me — contrato de sessão usado pelo frontend (src/saas/session.ts).
// Sem Supabase configurado, ou sem sessão, devolve sempre anónimo + FREE (mantém o funcionamento sem login).
import { buildEntitlements } from '../../shared/entitlements';
import { loadAccount } from '../_lib/account';
import { json, type Env } from '../_lib/env';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const anon = { user: null, role: null, status: 'active', entitlements: buildEntitlements('free'), subscription: null, vipSource: 'none' };
  try {
    const a = await loadAccount(request, env);
    if (!a) return json(anon);
    return json({ user: a.user, role: a.role, status: a.status, entitlements: a.entitlements, subscription: a.subscription, vipSource: a.vipSource });
  } catch {
    return json(anon); // falha de BD nunca concede nada: cai para FREE
  }
};
