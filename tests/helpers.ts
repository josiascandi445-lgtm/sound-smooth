import { createHmac } from 'node:crypto';
import { PaddleStorageUnavailable, type BeginOutcome, type PaddleEvent, PaddleStore, StoredSubscription, StoredTransaction } from '../shared/paddle';
import type { PlanId } from '../shared/entitlements';

export const SECRET = 'pdl_ntfset_test_secret';
export const USER = '11111111-1111-4111-8111-111111111111';
export const OTHER_USER = '22222222-2222-4222-8222-222222222222';
export const PRICE_MONTH = 'pri_month_test';
export const PRICE_YEAR = 'pri_year_test';

export const sign = (body: string, ts: number, secret = SECRET) => createHmac('sha256', secret).update(`${ts}:${body}`).digest('hex');
export const header = (body: string, ts: number, secret = SECRET) => `ts=${ts};h1=${sign(body, ts, secret)}`;

/** Armazenamento em memória com a mesma semântica que o de produção. */
export class MemoryStore implements PaddleStore {
  events = new Map<string, { processed: boolean; error: string | null }>();
  customers = new Map<string, string>(); // paddle customer → user
  users = new Set<string>([USER, OTHER_USER]);
  subs = new Map<string, StoredSubscription>();
  txns = new Map<string, StoredTransaction>();
  prices: Record<string, { planId: PlanId; interval: 'month' | 'year' }> = {
    [PRICE_MONTH]: { planId: 'vip', interval: 'month' },
    [PRICE_YEAR]: { planId: 'vip', interval: 'year' },
  };
  /** para simular uma falha de base de dados */
  failNextSave = false;

  /** clientes eliminados (a "era" é decidida na base de dados; aqui basta marcar) */
  erasedCustomers = new Set<string>();
  /** simula a função de registo em falta / base em baixo */
  storageDown = false;
  async beginEvent(ev: PaddleEvent): Promise<BeginOutcome> {
    if (this.storageDown) throw new PaddleStorageUnavailable('migration_missing');
    const erased = typeof ev.data?.customer_id === 'string' && this.erasedCustomers.has(ev.data.customer_id);
    const e = this.events.get(ev.event_id);
    if (!e) { this.events.set(ev.event_id, { processed: false, error: null }); return { result: 'new', erased }; }
    return { result: e.processed ? 'done' : 'retry', erased };
  }
  async finishEvent(id: string, error: string | null) {
    this.events.set(id, { processed: !(error?.startsWith('ERROR') || error?.startsWith('CONFLICT')), error });
  }
  async userIdForCustomer(c: string) { return this.customers.get(c) ?? null; }
  async userExists(u: string) { return this.users.has(u); }
  async linkCustomer(u: string, c: string): Promise<'linked' | 'exists' | 'conflict'> {
    const o = this.customers.get(c);
    if (o) return o === u ? 'exists' : 'conflict';
    this.customers.set(c, u); return 'linked';
  }
  async planForPrice(p: string) { return this.prices[p] ?? null; }
  async getSubscription(id: string) { return this.subs.get(id) ?? null; }
  async saveSubscription(r: StoredSubscription) {
    if (this.failNextSave) { this.failNextSave = false; throw new Error('db_down'); }
    this.subs.set(r.paddleSubscriptionId, r);
  }
  async saveTransaction(r: StoredTransaction) { this.txns.set(r.paddleTransactionId, r); }
  forUser(u: string) { return [...this.subs.values()].filter((s) => s.userId === u); }
}

let n = 0;
export function subEvent(
  type: string,
  at: string,
  o: Partial<{ id: string; status: string; price: string; customer: string; userId: string | null; start: string; end: string; cancel: boolean; canceledAt: string | null }> = {},
): PaddleEvent {
  n++;
  return {
    event_id: `evt_${n}`,
    event_type: type,
    occurred_at: at,
    notification_id: `ntf_${n}`,
    data: {
      id: o.id ?? 'sub_1',
      status: o.status ?? 'active',
      customer_id: o.customer ?? 'ctm_1',
      items: [{ price: { id: o.price ?? PRICE_MONTH } }],
      current_billing_period: { starts_at: o.start ?? '2026-12-10T10:00:00Z', ends_at: o.end ?? '2027-01-10T10:00:00Z' },
      scheduled_change: o.cancel ? { action: 'cancel', effective_at: o.end ?? '2027-01-10T10:00:00Z' } : null,
      custom_data: o.userId === null ? null : { user_id: o.userId ?? USER },
      canceled_at: o.canceledAt ?? null,
    },
  };
}

export function txnEvent(
  type: string,
  at: string,
  o: Partial<{ id: string; status: string; origin: string; subId: string; customer: string; start: string; end: string; userId: string | null }> = {},
): PaddleEvent {
  n++;
  return {
    event_id: `evt_${n}`,
    event_type: type,
    occurred_at: at,
    data: {
      id: o.id ?? `txn_${n}`,
      status: o.status ?? 'completed',
      origin: o.origin ?? 'web',
      subscription_id: o.subId ?? 'sub_1',
      customer_id: o.customer ?? 'ctm_1',
      currency_code: 'USD',
      details: { totals: { total: '599' } },
      custom_data: o.userId === null ? null : { user_id: o.userId ?? USER },
      ...(o.end ? { billing_period: { starts_at: o.start ?? at, ends_at: o.end } } : {}),
    },
  };
}
