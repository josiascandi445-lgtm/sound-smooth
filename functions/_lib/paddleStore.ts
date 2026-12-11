import type { BeginResult, PaddleEvent, PaddleStore, StoredSubscription, StoredTransaction } from '../../shared/paddle';
import type { PlanId } from '../../shared/entitlements';
import type { PaddleEnvName } from '../../shared/paddleApi';
import { Supabase, eq } from './supabase';

/** Implementação do PaddleStore sobre Supabase (tabelas em supabase/migrations/0001_foundation.sql). */
export class SupabasePaddleStore implements PaddleStore {
  constructor(private db: Supabase, private env: PaddleEnvName) {}

  async beginEvent(ev: PaddleEvent): Promise<BeginResult> {
    const inserted = await this.db.insertIfAbsent('paddle_events', {
      event_id: ev.event_id, environment: this.env, event_type: ev.event_type, occurred_at: ev.occurred_at,
      notification_id: ev.notification_id ?? null, payload: ev, processed: false,
    });
    if (inserted) return 'new';
    const rows = await this.db.select<{ processed: boolean }>('paddle_events', `event_id=${eq(ev.event_id)}&select=processed`);
    return rows[0]?.processed ? 'done' : 'retry';
  }

  async finishEvent(eventId: string, error: string | null): Promise<void> {
    const failed = !!error && error.startsWith('ERROR');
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

  async linkCustomer(userId: string, customerId: string): Promise<void> {
    await this.db.upsert('paddle_customers', { user_id: userId, paddle_customer_id: customerId, environment: this.env }, 'paddle_customer_id,environment');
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
