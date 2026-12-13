/// <reference types="@cloudflare/workers-types" />
// GET /api/me — contrato de sessão usado pelo frontend (src/saas/session.ts).
//  • sem token                      → anónimo + FREE (o player funciona sem conta)
//  • token recusado pelo Supabase   → 401 session_expired (único caso em que o frontend termina a sessão)
//  • Auth indisponível/mal configurado → 503 auth_unavailable (o frontend mantém a sessão e mostra erro)
//  • token válido, BD indisponível  → identidade da sessão + FREE + degraded (nunca esconde o utilizador)
import { buildEntitlements } from '../../shared/entitlements';
import { authenticateDetailed, bearer, loadAccount } from '../_lib/account';
import { json, supabaseConfigured, type Env } from '../_lib/env';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const free = buildEntitlements('free');
  const anon = { user: null, role: null, status: 'active', entitlements: free, subscription: null, vipSource: 'none', degraded: null };
  if (!supabaseConfigured(env) || !bearer(request)) return json(anon);

  // Só "token recusado pelo Supabase" é 401 (sessão inválida). Falha temporária/configuração → 503, e o frontend
  // mantém a sessão. Email por confirmar → 403. O `reason` não contém segredos e serve para diagnóstico.
  const auth = await authenticateDetailed(request, env).catch(() => ({ ok: false as const, kind: 'unavailable' as const, reason: 'auth_exception' }));
  if (!auth.ok) {
    if (auth.kind === 'invalid') return json({ error: 'session_expired', reason: auth.reason }, 401);
    if (auth.kind === 'unconfirmed') return json({ error: 'email_not_confirmed', reason: auth.reason }, 403);
    return json({ error: 'auth_unavailable', reason: auth.reason }, 503);
  }
  const user = auth.user;

  try {
    const a = await loadAccount(request, env, user);
    if (!a) return json({ error: 'session_expired' }, 401);
    return json({ user: a.user, role: a.role, status: a.status, entitlements: a.entitlements, subscription: a.subscription, vipSource: a.vipSource, degraded: a.degraded });
  } catch {
    return json({ ...anon, user: { id: user.id, email: user.email, name: user.name }, degraded: 'db_error' });
  }
};
