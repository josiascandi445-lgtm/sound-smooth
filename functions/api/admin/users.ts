/// <reference types="@cloudflare/workers-types" />
// GET /api/admin/users?q=&page= — lista e pesquisa por nome ou email (só admin).
import { sanitizeSearch } from '../../../shared/accounts';
import { resolveAccountPlan } from '../../../shared/accounts';
import { toGrant } from '../../_lib/account';
import { requireAdmin } from '../../_lib/admin';
import { json, paddleEnvName, type Env } from '../../_lib/env';
import { eq } from '../../_lib/supabase';

const PAGE = 25;

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const g = await requireAdmin(request, env);
  if (g instanceof Response) return g;
  const { db } = g;
  const url = new URL(request.url);
  const q = sanitizeSearch(url.searchParams.get('q'));
  const page = Math.max(0, Math.min(1000, Number(url.searchParams.get('page')) || 0));
  const filter = q ? `&or=(email.ilike.*${encodeURIComponent(q)}*,name.ilike.*${encodeURIComponent(q)}*)` : '';
  const rows = await db.select<{ id: string; email: string | null; name: string | null; status: string; created_at: string }>(
    'profiles', `select=id,email,name,status,created_at${filter}&order=created_at.desc&limit=${PAGE + 1}&offset=${page * PAGE}`);
  const slice = rows.slice(0, PAGE);
  const ids = slice.map((r) => r.id);
  const inList = `in.(${ids.join(',')})`;
  const penv = paddleEnvName(env);
  const [subs, grants] = ids.length
    ? await Promise.all([
        db.select<{ user_id: string; status: string; current_period_end: string | null; status_changed_at: string | null }>('subscriptions', `user_id=${inList}&environment=${eq(penv)}&select=user_id,status,current_period_end,status_changed_at`),
        db.select<{ user_id: string; plan_id: 'vip' | 'free'; expires_at: string | null; revoked_at: string | null }>('manual_plan_grants', `user_id=${inList}&revoked_at=is.null&select=user_id,plan_id,expires_at,revoked_at`),
      ])
    : [[], []];
  const now = new Date();
  const users = slice.map((r) => {
    const resolved = resolveAccountPlan({
      status: r.status, now,
      subs: subs.filter((s) => s.user_id === r.id).map((s) => ({ status: s.status, currentPeriodEnd: s.current_period_end, statusChangedAt: s.status_changed_at })),
      grants: grants.filter((x) => x.user_id === r.id).map((x) => toGrant({ plan_id: x.plan_id, expires_at: x.expires_at, revoked_at: x.revoked_at })),
    });
    return { id: r.id, email: r.email, name: r.name, status: r.status, createdAt: r.created_at, plan: resolved.entitlements.plan, vipSource: resolved.source };
  });
  return json({ users, page, hasMore: rows.length > PAGE });
};
