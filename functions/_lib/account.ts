import { DEFAULT_PLANS, entitlementsFor, type Entitlements, type Overrides, type PlanConfig, type PlanId, type SubscriptionState } from '../../shared/entitlements';
import { paddleEnvName, supabaseConfigured, type Env } from './env';
import { Supabase, eq } from './supabase';

export interface SubRow {
  paddle_subscription_id: string; status: string; interval: string | null; current_period_start: string | null;
  current_period_end: string | null; cancel_at_period_end: boolean; status_changed_at: string | null; plan_id: PlanId;
}
export interface Account {
  user: { id: string; email: string | null };
  entitlements: Entitlements;
  subscription: { status: string; interval: string | null; currentPeriodStart: string | null; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean } | null;
  /** subscrição que conta para o plano atual (para o portal) */
  activeSubscriptionId: string | null;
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

async function loadPlans(db: Supabase): Promise<Record<PlanId, PlanConfig>> {
  // A BD pode ajustar limites/features; falha → valores por defeito do código (mesma fonte que os testes).
  try {
    const rows = await db.select<{ id: PlanId; limits: Record<string, unknown> | null; features: Record<string, boolean> | null }>('plans', 'select=id,limits,features');
    const out = structuredClone(DEFAULT_PLANS);
    for (const r of rows) if (out[r.id]) { Object.assign(out[r.id].limits, r.limits ?? {}); Object.assign(out[r.id].features, r.features ?? {}); }
    return out;
  } catch { return DEFAULT_PLANS; }
}

export async function loadAccount(req: Request, env: Env): Promise<Account | null> {
  const db = new Supabase(env);
  const user = await authenticate(req, env, db);
  if (!user) return null;
  const penv = paddleEnvName(env);
  const [subs, plans, ov] = await Promise.all([
    db.select<SubRow>('subscriptions', `user_id=${eq(user.id)}&environment=${eq(penv)}&select=*&order=updated_at.desc`),
    loadPlans(db),
    db.select<{ limits: Overrides['limits']; features: Overrides['features'] }>('user_limit_overrides', `user_id=${eq(user.id)}&select=limits,features`).catch(() => []),
  ]);
  const states: SubscriptionState[] = subs.map((s) => ({ status: s.status, currentPeriodEnd: s.current_period_end, statusChangedAt: s.status_changed_at }));
  const now = new Date();
  const entitlements = entitlementsFor(states, now, plans, ov[0]);
  // a subscrição "principal" é a primeira que concede VIP; senão a mais recente
  const grants = subs.find((s) => entitlementsFor([{ status: s.status, currentPeriodEnd: s.current_period_end, statusChangedAt: s.status_changed_at }], now, plans).plan === 'vip');
  const main = grants ?? subs[0] ?? null;
  return {
    user: { id: user.id, email: user.email },
    entitlements,
    subscription: main ? { status: main.status, interval: main.interval, currentPeriodStart: main.current_period_start, currentPeriodEnd: main.current_period_end, cancelAtPeriodEnd: main.cancel_at_period_end } : null,
    activeSubscriptionId: main?.paddle_subscription_id ?? null,
  };
}
