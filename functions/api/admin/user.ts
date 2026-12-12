/// <reference types="@cloudflare/workers-types" />
// GET  /api/admin/user?id=…  — detalhe de um utilizador (só admin).
// POST /api/admin/user       — {id, action: suspend|reactivate|grant_vip|revoke_vip, reason, expiresAt?} com registo de auditoria.
import { adminActionAllowed, isUuid, validateReason, type AdminAction } from '../../../shared/accounts';
import { audit, requireAdmin } from '../../_lib/admin';
import { json, paddleEnvName, type Env } from '../../_lib/env';
import { eq } from '../../_lib/supabase';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const g = await requireAdmin(request, env);
  if (g instanceof Response) return g;
  const id = new URL(request.url).searchParams.get('id');
  if (!isUuid(id)) return json({ error: 'bad_id' }, 400);
  const { db } = g;
  const penv = paddleEnvName(env);
  const [profile, role, subs, grants, txns, log] = await Promise.all([
    db.select('profiles', `id=${eq(id)}&select=id,email,name,status,suspended_at,suspended_reason,created_at`),
    db.select<{ role: string }>('admin_roles', `user_id=${eq(id)}&select=role`),
    db.select('subscriptions', `user_id=${eq(id)}&environment=${eq(penv)}&select=paddle_subscription_id,status,interval,current_period_start,current_period_end,cancel_at_period_end,canceled_at,updated_at&order=updated_at.desc`),
    db.select('manual_plan_grants', `user_id=${eq(id)}&select=id,plan_id,reason,created_at,expires_at,revoked_at,granted_by&order=created_at.desc&limit=20`),
    db.select('transactions', `user_id=${eq(id)}&environment=${eq(penv)}&select=paddle_transaction_id,status,origin,amount,currency_code,occurred_at&order=occurred_at.desc&limit=20`),
    db.select('audit_log', `target_user_id=${eq(id)}&select=id,at,actor,action,detail&order=at.desc&limit=50`),
  ]);
  if (!profile[0]) return json({ error: 'not_found' }, 404);
  return json({ profile: profile[0], isAdmin: role[0]?.role === 'admin', subscriptions: subs, grants, transactions: txns, activity: log });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const g = await requireAdmin(request, env);
  if (g instanceof Response) return g;
  const { db, actorId } = g;
  const body = (await request.json().catch(() => null)) as { id?: unknown; action?: unknown; reason?: unknown; expiresAt?: unknown } | null;
  if (!body || !isUuid(body.id)) return json({ error: 'bad_id' }, 400);
  const actions: AdminAction[] = ['suspend', 'reactivate', 'grant_vip', 'revoke_vip'];
  const action = actions.find((a) => a === body.action);
  if (!action) return json({ error: 'bad_action' }, 400);
  const reason = validateReason(body.reason);
  if (!reason.ok) return json({ error: 'bad_reason', message: reason.error }, 400);
  let expiresAt: string | null = null;
  if (action === 'grant_vip' && body.expiresAt) {
    const t = typeof body.expiresAt === 'string' ? Date.parse(body.expiresAt) : NaN;
    if (Number.isNaN(t) || t <= Date.now()) return json({ error: 'bad_expiry', message: 'A data de fim tem de ser futura.' }, 400);
    expiresAt = new Date(t).toISOString();
  }
  const targetId = body.id;
  const exists = await db.select<{ id: string }>('profiles', `id=${eq(targetId)}&select=id`);
  if (!exists[0]) return json({ error: 'not_found' }, 404);
  const targetIsAdmin = (await db.select<{ role: string }>('admin_roles', `user_id=${eq(targetId)}&select=role`))[0]?.role === 'admin';
  const allowed = adminActionAllowed({ actorId, targetId, targetIsAdmin, action });
  if (!allowed.ok) return json({ error: 'not_allowed', message: allowed.error }, 403);

  const now = new Date().toISOString();
  // 1) regista a intenção ANTES de agir; 2) age; falhar a auditoria impede a ação
  await audit(db, actorId, `admin.${action}`, targetId, { reason: reason.value, expiresAt });
  if (action === 'suspend' || action === 'reactivate') {
    const suspend = action === 'suspend';
    await db.update('profiles', `id=${eq(targetId)}`, { status: suspend ? 'suspended' : 'active', suspended_at: suspend ? now : null, suspended_reason: suspend ? reason.value : null, updated_at: now });
    await db.setBanned(targetId, suspend); // bloqueia também o início/renovação de sessão no Supabase Auth
  } else if (action === 'grant_vip') {
    await db.upsert('manual_plan_grants', { user_id: targetId, plan_id: 'vip', granted_by: actorId, reason: reason.value, expires_at: expiresAt });
  } else {
    await db.update('manual_plan_grants', `user_id=${eq(targetId)}&revoked_at=is.null`, { revoked_at: now, revoked_by: actorId });
  }
  return json({ ok: true });
};
