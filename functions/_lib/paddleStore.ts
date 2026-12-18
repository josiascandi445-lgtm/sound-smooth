import { PaddleStorageUnavailable, type BeginOutcome, type PaddleEvent, PaddleStore, StoredSubscription, StoredTransaction } from '../../shared/paddle';
import type { PlanId } from '../../shared/entitlements';
import type { PaddleEnvName } from '../../shared/paddleApi';
import { Supabase, SupabaseRpcError, eq } from './supabase';

/** Implementação do PaddleStore sobre Supabase (tabelas em supabase/migrations/0001_foundation.sql). */
export class SupabasePaddleStore implements PaddleStore {
  constructor(private db: Supabase, private env: PaddleEnvName) {}

  /**
   * Regista o evento pela função SQL `record_paddle_event` (migração 0004): idempotente, só guarda a versão reduzida e classifica
   * o sujeito (eliminado ou não). Qualquer falha (função em falta incluída) lança PaddleStorageUnavailable: NÃO há caminho
   * alternativo que guarde o payload completo. O webhook responde 503 e a Paddle repete.
   */
  async beginEvent(ev: PaddleEvent): Promise<BeginOutcome> {
    try {
      const r = await this.db.rpc<{ state?: string; erased?: boolean }>('record_paddle_event', { p_event: ev, p_env: this.env });
      if (r?.state !== 'new' && r?.state !== 'retry' && r?.state !== 'done') throw new Error('bad_response');
      return { result: r.state, erased: r.erased === true };
    } catch (e) {
      const code = e instanceof SupabaseRpcError ? (e.code === 'PGRST202' || e.status === 404 ? 'migration_missing' : `rpc_${e.status}`) : 'unavailable';
      throw new PaddleStorageUnavailable(code);
    }
  }

  async finishEvent(eventId: string, error: string | null): Promise<void> {
    const failed = !!error && (error.startsWith('ERROR') || error.startsWith('CONFLICT')); // CONFLICT fica por concluir: um reenvio da Paddle volta a avaliá-lo
    await this.db.update('paddle_events', `event_id=${eq(eventId)}`, { processed: !failed, error, processed_at: failed ? null : new Date().toISOString() });
  }

  async userIdForCustomer(customerId: string): Promise<string | null> {
    const r = await this.db.select<{ user_id: string }>('paddle_customers', `paddle_customer_id=${eq(customerId)}&environment=${eq(this.env)}&select=user_id`);
    return r[0]?.user_id ?? null;
  }

  async userExists(userId: string): Promise<boolean> {
    const r = await this.db.select<{ id: string }>('profiles', `id=${eq(userId)}&select=id`);
    return r.length > 0;
  }

  /** Nunca re-aponta um cliente já ligado: insere só se não existir (PK paddle_customer_id+environment) e lê sempre o dono real. */
  async linkCustomer(userId: string, customerId: string): Promise<'linked' | 'exists' | 'conflict'> {
    const owner = await this.userIdForCustomer(customerId);
    if (owner) return owner === userId ? 'exists' : 'conflict';
    const inserted = await this.db.insertIfAbsent('paddle_customers', { user_id: userId, paddle_customer_id: customerId, environment: this.env });
    if (inserted) return 'linked';
    // perdeu uma corrida com outro evento: o dono é quem ganhou
    return (await this.userIdForCustomer(customerId)) === userId ? 'exists' : 'conflict';
  }

  async planForPrice(priceId: string): Promise<{ planId: PlanId; interval: 'month' | 'year' } | null> {
    const r = await this.db.select<{ plan_id: PlanId; interval: 'month' | 'year' }>('plan_prices', `paddle_price_id=${eq(priceId)}&environment=${eq(this.env)}&select=plan_id,interval`);
    return r[0] ? { planId: r[0].plan_id, interval: r[0].interval } : null;
  }

  async getSubscription(id: string): Promise<StoredSubscription | null> {
    const r = await this.db.select<Record<string, unknown>>('subscriptions', `paddle_subscription_id=${eq(id)}&environment=${eq(this.env)}&select=*`);
    const x = r[0];
    if (!x) return null;
    return {
      paddleSubscriptionId: x.paddle_subscription_id as string, userId: x.user_id as string, planId: x.plan_id as PlanId,
      interval: (x.interval as 'month' | 'year' | null) ?? null, paddlePriceId: x.paddle_price_id as string, status: x.status as string,
      currentPeriodStart: (x.current_period_start as string | null) ?? null, currentPeriodEnd: (x.current_period_end as string | null) ?? null,
      cancelAtPeriodEnd: !!x.cancel_at_period_end, scheduledChangeAt: (x.scheduled_change_at as string | null) ?? null,
      canceledAt: (x.canceled_at as string | null) ?? null, statusChangedAt: x.status_changed_at as string, lastEventAt: x.last_event_at as string,
    };
  }

  async saveSubscription(s: StoredSubscription): Promise<void> {
    await this.db.upsert('subscriptions', {
      paddle_subscription_id: s.paddleSubscriptionId, environment: this.env, user_id: s.userId, plan_id: s.planId, interval: s.interval,
      paddle_price_id: s.paddlePriceId, status: s.status, current_period_start: s.currentPeriodStart, current_period_end: s.currentPeriodEnd,
      cancel_at_period_end: s.cancelAtPeriodEnd, scheduled_change_at: s.scheduledChangeAt, canceled_at: s.canceledAt,
      status_changed_at: s.statusChangedAt, last_event_at: s.lastEventAt, updated_at: new Date().toISOString(),
    }, 'paddle_subscription_id,environment');
  }

  async saveTransaction(t: StoredTransaction): Promise<void> {
    await this.db.upsert('transactions', {
      paddle_transaction_id: t.paddleTransactionId, environment: this.env, user_id: t.userId, paddle_subscription_id: t.paddleSubscriptionId,
      status: t.status, origin: t.origin, amount: t.amount, currency_code: t.currencyCode, occurred_at: t.occurredAt,
    }, 'paddle_transaction_id,environment');
  }
}
