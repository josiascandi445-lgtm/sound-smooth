/// <reference types="@cloudflare/workers-types" />
// GET /api/me — contrato de sessão usado pelo frontend (src/saas/session.ts).
//  • sem token                      → anónimo + FREE (o player funciona sem conta)
//  • token inválido/expirado        → 401 session_expired (o frontend mostra "sessão expirada")
//  • token válido, BD indisponível  → identidade da sessão + FREE + degraded (nunca esconde o utilizador)
import { buildEntitlements } from '../../shared/entitlements';
import { authenticate, bearer, loadAccount } from '../_lib/account';
import { json, supabaseConfigured, type Env } from '../_lib/env';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const free = buildEntitlements('free');
  const anon = { user: null, role: null, status: 'active', entitlements: free, subscription: null, vipSource: 'none', degraded: null };
  if (!supabaseConfigured(env) || !bearer(request)) return json(anon);

  let user: Awaited<ReturnType<typeof authenticate>> = null;
  try { user = await authenticate(request, env); } catch { /* Supabase Auth inacessível */ }
  if (!user) return json({ error: 'session_expired' }, 401);

  try {
    const a = await loadAccount(request, env, user);
    if (!a) return json({ error: 'session_expired' }, 401);
    return json({ user: a.user, role: a.role, status: a.status, entitlements: a.entitlements, subscription: a.subscription, vipSource: a.vipSource, degraded: a.degraded });
  } catch {
    return json({ ...anon, user: { id: user.id, email: user.email, name: user.name }, degraded: 'db_error' });
  }
};
