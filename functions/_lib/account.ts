import { DEFAULT_PLANS, type Entitlements, type Overrides, type PlanConfig, type PlanId } from '../../shared/entitlements';
import { resolveAccountPlan, type ManualGrant } from '../../shared/accounts';
import { paddleEnvName, supabaseConfigured, type Env } from './env';
import { Supabase, eq } from './supabase';

export interface SubRow {
  paddle_subscription_id: string; status: string; interval: string | null; current_period_start: string | null;
  current_period_end: string | null; cancel_at_period_end: boolean; status_changed_at: string | null; plan_id: PlanId;
}
export interface Account {
  user: { id: string; email: string | null; name: string | null };
  status: 'active' | 'suspended';
  role: string | null;
  entitlements: Entitlements;
  vipSource: 'subscription' | 'manual' | 'none';
  subscription: { status: string; interval: string | null; currentPeriodStart: string | null; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean } | null;
  /** subscrição que conta para o plano atual (para o portal) */
  activeSubscriptionId: string | null;
  /** não nulo quando a base de dados falhou: a identidade vem da sessão e o plano cai para FREE */
  degraded: string | null;
}

export const bearer = (req: Request): string | null => {
  const h = req.headers.get('authorization') ?? '';
  return h.toLowerCase().startsWith('bearer ') ? h.slice(7).trim() || null : null;
};

/** Utilizador autenticado (token validado no Supabase) ou null. Exige email confirmado. */
export async function authenticate(req: Request, env: Env, db = new Supabase(env)) {
  if (!supabaseConfigured(env)) return null;
  const token = bearer(req);
  if (!token) return null;
  const u = await db.getUser(token);
  return u && u.emailConfirmed ? u : null;
}

/** Como `authenticate`, mas diz porque falhou (para /api/me distinguir sessão inválida de falha temporária). */
export async function authenticateDetailed(req: Request, env: Env, db = new Supabase(env)): Promise<
  { ok: true; user: NonNullable<Awaited<ReturnType<typeof authenticate>>> } | { ok: false; kind: 'invalid' | 'unconfirmed' | 'unavailable'; reason: string }
> {
  const token = bearer(req);
  if (!supabaseConfigured(env) || !token) return { ok: false, kind: 'invalid', reason: 'no_token' };
  const v = await db.verifyToken(token);
  if (v.status === 'invalid') return { ok: false, kind: 'invalid', reason: v.reason };
  if (v.status === 'unavailable') return { ok: false, kind: 'unavailable', reason: v.reason };
  if (!v.user.emailConfirmed) return { ok: false, kind: 'unconfirmed', reason: 'email_not_confirmed' };
  return { ok: true, user: v.user };
}

export async function loadPlans(db: Supabase): Promise<Record<PlanId, PlanConfig>> {
  // A BD pode ajustar limites/features; falha → valores por defeito do código (mesma fonte que os testes).
  try {
    const rows = await db.select<{ id: PlanId; limits: Record<string, unknown> | null; features: Record<string, boolean> | null }>('plans', 'select=id,limits,features');
    const out = structuredClone(DEFAULT_PLANS);
    for (const r of rows) if (out[r.id]) { Object.assign(out[r.id].limits, r.limits ?? {}); Object.assign(out[r.id].features, r.features ?? {}); }
    return out;
  } catch { return DEFAULT_PLANS; }
}

interface GrantRow { plan_id: PlanId; expires_at: string | null; revoked_at: string | null }
export const toGrant = (g: GrantRow): ManualGrant => ({ planId: g.plan_id, expiresAt: g.expires_at, revokedAt: g.revoked_at });

type AuthUser = NonNullable<Awaited<ReturnType<typeof authenticate>>>;

export async function loadAccount(req: Request, env: Env, pre?: AuthUser): Promise<Account | null> {
  const db = new Supabase(env);
  const user = pre ?? (await authenticate(req, env, db));
  if (!user) return null;
  const penv = paddleEnvName(env);
  let degraded: string | null = null;
  // leituras críticas (perfil, subscrições) marcam a resposta como degradada em vez de esconder o utilizador
  const critical = <T,>(p: Promise<T>, fb: T): Promise<T> => p.catch(() => { degraded = 'db_error'; return fb; });
  const optional = <T,>(p: Promise<T>, fb: T): Promise<T> => p.catch(() => fb);
  const [subs, plans, ov, grants, profile, role] = await Promise.all([
    critical(db.select<SubRow>('subscriptions', `user_id=${eq(user.id)}&environment=${eq(penv)}&select=*&order=updated_at.desc`), [] as SubRow[]),
    loadPlans(db),
    optional(db.select<{ limits: Overrides['limits']; features: Overrides['features'] }>('user_limit_overrides', `user_id=${eq(user.id)}&select=limits,features`), []),
    optional(db.select<GrantRow>('manual_plan_grants', `user_id=${eq(user.id)}&revoked_at=is.null&select=plan_id,expires_at,revoked_at`), [] as GrantRow[]),
    critical(db.select<{ name: string | null; status: string }>('profiles', `id=${eq(user.id)}&select=name,status`), null as { name: string | null; status: string }[] | null),
    optional(db.select<{ role: string }>('admin_roles', `user_id=${eq(user.id)}&select=role`), []),
  ]);

  // Auto-reparação: conta criada antes do trigger/migração não tem linha em `profiles` (o nome ficava vazio).
  let prof = profile?.[0] ?? null;
  if (profile && !prof) {
    try {
      await db.insertIfAbsent('profiles', { id: user.id, email: user.email, name: user.name });
      prof = { name: user.name, status: 'active' };
    } catch { degraded = 'db_error'; }
  }

  const status: 'active' | 'suspended' = prof?.status === 'suspended' ? 'suspended' : 'active';
  const now = new Date();
  const toState = (s: SubRow) => ({ status: s.status, currentPeriodEnd: s.current_period_end, statusChangedAt: s.status_changed_at });
  const resolved = resolveAccountPlan({ status, subs: subs.map(toState), grants: grants.map(toGrant), now, plans, overrides: ov[0] });
  // a subscrição "principal" é a primeira que concede VIP; senão a mais recente
  const grantsVip = subs.find((s) => resolveAccountPlan({ status, subs: [toState(s)], grants: [], now, plans }).entitlements.plan === 'vip');
  const main = grantsVip ?? subs[0] ?? null;
  return {
    // nome: perfil na BD; se vazio, o que foi indicado no registo (metadados da sessão)
    user: { id: user.id, email: user.email, name: prof?.name ?? user.name },
    status,
    role: role[0]?.role ?? null,
    entitlements: resolved.entitlements,
    vipSource: resolved.source,
    subscription: main ? { status: main.status, interval: main.interval, currentPeriodStart: main.current_period_start, currentPeriodEnd: main.current_period_end, cancelAtPeriodEnd: main.cancel_at_period_end } : null,
    activeSubscriptionId: main?.paddle_subscription_id ?? null,
    degraded,
  };
}
