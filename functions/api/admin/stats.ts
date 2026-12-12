/// <reference types="@cloudflare/workers-types" />
// GET /api/admin/stats — estatísticas gerais (só admin). Calculado no servidor com a mesma lógica de planos.
import { computeStats } from '../../../shared/accounts';
import { requireAdmin } from '../../_lib/admin';
import { json, paddleEnvName, type Env } from '../../_lib/env';
import { eq } from '../../_lib/supabase';

const CAP = 10000; // limite de linhas lidas (suficiente para esta fase; acima disto passar a agregação em SQL)

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const g = await requireAdmin(request, env);
  if (g instanceof Response) return g;
  const { db } = g;
  const penv = paddleEnvName(env);
  const [totalUsers, suspendedUsers, users, subs, grants, txns] = await Promise.all([
    db.count('profiles'),
    db.count('profiles', 'status=eq.suspended'),
    db.select<{ id: string }>('profiles', `select=id&limit=${CAP}`),
    db.select<{ user_id: string; status: string; current_period_end: string | null; status_changed_at: string | null }>('subscriptions', `environment=${eq(penv)}&select=user_id,status,current_period_end,status_changed_at&limit=${CAP}`),
    db.select<{ user_id: string; plan_id: 'vip' | 'free'; expires_at: string | null; revoked_at: string | null }>('manual_plan_grants', `revoked_at=is.null&select=user_id,plan_id,expires_at,revoked_at&limit=${CAP}`),
    db.select<{ status: string; amount: string | null; currency_code: string | null }>('transactions', `environment=${eq(penv)}&select=status,amount,currency_code&limit=${CAP}`),
  ]);
  const stats = computeStats({
    totalUsers, suspendedUsers, now: new Date(), userIds: users.map((u) => u.id),
    subs: subs.map((s) => ({ userId: s.user_id, status: s.status, currentPeriodEnd: s.current_period_end, statusChangedAt: s.status_changed_at })),
    grants: grants.map((x) => ({ userId: x.user_id, planId: x.plan_id, expiresAt: x.expires_at, revokedAt: x.revoked_at })),
    transactions: txns.map((t) => ({ status: t.status, amount: t.amount, currency: t.currency_code })),
  });
  return json({ environment: penv, stats, truncated: users.length >= CAP });
};
