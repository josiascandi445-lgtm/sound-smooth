/// <reference types="@cloudflare/workers-types" />
// POST /api/account/delete {password, confirm:'ELIMINAR'} — elimina a PRÓPRIA conta.
// Ordem (nada destrutivo antes de todas as validações): sessão → pedido → cobrança verificada na Paddle →
// reautenticação (palavra-passe) → `prepare_user_erasure` (valida e regista a intenção; NÃO altera dados) → apaga o utilizador no
// Supabase Auth. A limpeza (tombstones, eventos, auditoria, erros, registo da eliminação) é um trigger BEFORE DELETE em `profiles`
// (migração 0004): corre na mesma transação que a eliminação, por isso é tudo ou nada. Se o passo do Auth falhar, nada mudou.
import { validateDeleteBody } from '../../../shared/accountDeletion';
import { authenticate } from '../../_lib/account';
import { assessDeletion } from '../../_lib/deletion';
import { json, supabaseConfigured, type Env } from '../../_lib/env';
import { Supabase, SupabaseRpcError } from '../../_lib/supabase';

// registo seguro: etapa e resultado, nunca e-mail, nome, palavra-passe, ids ou tokens
const log = (stage: string, extra: Record<string, unknown> = {}) => console.error('account_deletion', JSON.stringify({ stage, ...extra }));

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!supabaseConfigured(env)) return json({ error: 'not_configured' }, 503);
  const db = new Supabase(env);
  const user = await authenticate(request, env, db);
  if (!user) return json({ error: 'auth_required' }, 401);
  if (!user.email) return json({ error: 'no_email' }, 400);

  const body = validateDeleteBody(await request.json().catch(() => null));
  if (!body.ok) return json({ error: body.error }, 400);

  // 1) cobrança e restrições (bloqueia antes de qualquer reautenticação ou alteração)
  const a = await assessDeletion(env, db, user.id);
  if (!a.canDelete) { log('blocked', { blockers: a.blockers.map((b) => b.code) }); return json({ error: 'deletion_blocked', blockers: a.blockers }, 409); }

  // 2) reautenticação
  const pw = await db.verifyPassword(user.email, body.password);
  if (pw === 'wrong') { log('reauth_failed'); return json({ error: 'reauth_failed' }, 403); }
  if (pw === 'unavailable') { log('reauth_unavailable'); return json({ error: 'reauth_unavailable' }, 503); }

  // 3) validações finais na base de dados + intenção (ids de clientes Paddle descobertos). Não altera dados.
  try {
    await db.rpc('prepare_user_erasure', { p_user: user.id, p_customer_ids: a.customerIds });
  } catch (e) {
    if (e instanceof SupabaseRpcError) {
      if (e.code === 'PGRST202' || e.status === 404) { log('migration_missing'); return json({ error: 'migration_missing' }, 503); }
      if (['active_subscription', 'last_admin', 'account_suspended'].includes(e.message)) { log('blocked_by_database', { code: e.message }); return json({ error: 'deletion_blocked', blockers: [{ code: e.message === 'active_subscription' ? 'subscription_open' : e.message }] }, 409); }
    }
    log('prepare_failed', { error: e instanceof Error ? e.name : 'unknown' });
    return json({ error: 'deletion_failed', step: 'prepare' }, 500);
  }

  // 4) elimina o utilizador no Supabase Auth: a cascata e o trigger de limpeza correm na mesma transação.
  //    Se falhar (ou o trigger abortar, ex.: subscrição criada entretanto), NADA foi alterado e o pedido é repetível.
  try {
    await db.deleteAuthUser(user.id);
  } catch (e) {
    log('auth_delete_failed', { error: e instanceof Error ? e.message : 'unknown' });
    return json({ error: 'deletion_failed', step: 'account' }, 500);
  }

  log('deleted');
  return json({ ok: true });
};
