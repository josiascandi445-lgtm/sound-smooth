import { evaluateDeletion, type Blocker, type PaddleSubView } from '../../shared/accountDeletion';
import { describePaddleFailure, getPaddleSubscription, listPaddleSubscriptions, type PaddleSubscriptionInfo } from '../../shared/paddleApi';
import { paddleEnvName, type Env } from './env';
import { Supabase, eq } from './supabase';

export interface DeletionAssessment {
  canDelete: boolean; blockers: Blocker[]; subscriptions: PaddleSubView[];
  /** ids de clientes Paddle conhecidos (BD + descobertos na Paddle): vão para a intenção de eliminação. Uso interno, nunca vai ao browser. */
  customerIds: string[];
}

/**
 * Avalia se a conta pode ser eliminada. O estado de cobrança vem da PADDLE (fonte de verdade), não só da nossa cópia,
 * porque os webhooks podem ter falhado. Qualquer dúvida (Paddle inacessível, chave em falta, leitura falhada) bloqueia.
 */
export async function assessDeletion(env: Env, db: Supabase, userId: string): Promise<DeletionAssessment> {
  const penv = paddleEnvName(env);
  let unverifiable = false;
  let suspended = false;
  let lastAdmin = false;
  const found = new Map<string, PaddleSubscriptionInfo>();
  const customerIds = new Set<string>();

  try {
    const [prof, subsLocal, customers, role] = await Promise.all([
      db.select<{ status: string }>('profiles', `id=${eq(userId)}&select=status`),
      db.select<{ paddle_subscription_id: string; environment: string; status: string }>('subscriptions', `user_id=${eq(userId)}&select=paddle_subscription_id,environment,status`),
      db.select<{ paddle_customer_id: string; environment: string }>('paddle_customers', `user_id=${eq(userId)}&select=paddle_customer_id,environment`),
      db.select<{ role: string }>('admin_roles', `user_id=${eq(userId)}&select=role`),
    ]);
    suspended = prof[0]?.status === 'suspended';
    if (role[0]?.role === 'admin') lastAdmin = (await db.count('admin_roles', 'role=eq.admin')) <= 1;

    // registos noutro ambiente (sandbox/live) não se podem confirmar com esta chave: se não estão cancelados, bloqueia
    if (subsLocal.some((s) => s.environment !== penv && s.status !== 'canceled')) unverifiable = true;

    const ids = subsLocal.filter((s) => s.environment === penv).map((s) => s.paddle_subscription_id);
    const custs = customers.filter((c) => c.environment === penv).map((c) => c.paddle_customer_id);
    custs.forEach((c) => customerIds.add(c));
    if (ids.length || custs.length) {
      if (!env.PADDLE_API_KEY) unverifiable = true;
      else {
        const cfg = { env: penv, apiKey: env.PADDLE_API_KEY };
        try {
          for (const s of await listPaddleSubscriptions(cfg, custs)) found.set(s.id, s);
          for (const id of ids) if (!found.has(id)) found.set(id, await getPaddleSubscription(cfg, id));
          for (const s of found.values()) if (s.customerId) customerIds.add(s.customerId);
        } catch (e) {
          unverifiable = true;
          const f = describePaddleFailure(e);
          console.error('paddle_deletion_check_failed', JSON.stringify({ ...f.log, env: penv }));
        }
      }
    }
  } catch {
    unverifiable = true;
    console.error('account_deletion_check_failed', JSON.stringify({ step: 'database' }));
  }

  const subscriptions: PaddleSubView[] = [...found.values()].map((s) => ({ id: s.id, status: s.status, scheduledCancel: s.scheduledCancel, periodEnd: s.periodEnd }));
  return { ...evaluateDeletion({ subs: subscriptions, unverifiable, suspended, lastAdmin }), subscriptions, customerIds: [...customerIds] };
}
