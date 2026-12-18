/**
 * Núcleo da integração Paddle (sem dependências de runtime): verificação de assinatura e processamento de eventos.
 * Funciona em Cloudflare Workers e em Node (usa Web Crypto). Regras confirmadas na documentação da Paddle:
 *  - cabeçalho `Paddle-Signature: ts=<unix>;h1=<hex>` (pode haver vários h1 durante rotação de segredo);
 *  - assinatura = HMAC-SHA256 de `${ts}:${corpoBruto}` com o segredo do destino de notificações;
 *  - tolerância de 5 s no timestamp; a entrega é "pelo menos uma vez" e SEM garantia de ordem
 *    (deduplicar por event_id e comparar occurred_at);
 *  - um cancelamento agendado mantém o estado até ao fim do período e só depois passa a `canceled`.
 */
import type { PlanId } from './entitlements';

/* ------------------------------ assinatura ------------------------------ */

export type VerifyResult = { ok: true } | { ok: false; reason: 'missing_header' | 'bad_header' | 'timestamp' | 'mismatch' | 'no_secret' };

export function parseSignatureHeader(header: string): { ts: number; h1: string[] } | null {
  let ts = NaN;
  const h1: string[] = [];
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k === 'ts') ts = Number(v);
    else if (k === 'h1' && v) h1.push(v);
  }
  if (!Number.isFinite(ts) || !h1.length) return null;
  return { ts, h1 };
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length % 2 !== 0 || /[^0-9a-f]/i.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** `rawBody` tem de ser o corpo EXATO recebido (sem reformatar), senão a assinatura nunca coincide. */
export async function verifyPaddleSignature(
  rawBody: string,
  header: string | null,
  secret: string | undefined,
  opts: { nowSec?: number; toleranceSec?: number } = {},
): Promise<VerifyResult> {
  if (!secret) return { ok: false, reason: 'no_secret' };
  if (!header) return { ok: false, reason: 'missing_header' };
  const parsed = parseSignatureHeader(header);
  if (!parsed) return { ok: false, reason: 'bad_header' };
  const now = opts.nowSec ?? Math.floor(Date.now() / 1000);
  const tol = opts.toleranceSec ?? 5;
  if (Math.abs(now - parsed.ts) > tol) return { ok: false, reason: 'timestamp' };

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const data = enc.encode(`${parsed.ts}:${rawBody}`);
  for (const h of parsed.h1) {
    const sig = hexToBytes(h);
    if (sig && (await crypto.subtle.verify('HMAC', key, sig as BufferSource, data))) return { ok: true }; // comparação em tempo constante
  }
  return { ok: false, reason: 'mismatch' };
}

/* -------------------------------- eventos -------------------------------- */

export interface PaddleEvent {
  event_id: string;
  event_type: string;
  occurred_at: string;
  notification_id?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: Record<string, any>;
}

export interface StoredSubscription {
  paddleSubscriptionId: string;
  userId: string;
  planId: PlanId;
  interval: 'month' | 'year' | null;
  paddlePriceId: string;
  status: string;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  scheduledChangeAt: string | null;
  canceledAt: string | null;
  statusChangedAt: string;
  /** occurred_at do último evento aplicado: protege contra eventos fora de ordem */
  lastEventAt: string;
}

export interface StoredTransaction {
  paddleTransactionId: string;
  userId: string | null;
  paddleSubscriptionId: string | null;
  status: string;
  origin: string | null;
  amount: string | null;
  currencyCode: string | null;
  occurredAt: string;
}

export type BeginResult = 'new' | 'retry' | 'done';

/** `erased`: o evento é de um sujeito eliminado (a "era" da entidade decide; ver supabase/migrations/0004). Nunca se associa a uma conta. */
export interface BeginOutcome { result: BeginResult; erased: boolean }

/** O armazenamento não conseguiu registar o evento. Nada foi guardado: o webhook responde 503 e a Paddle volta a tentar. */
export class PaddleStorageUnavailable extends Error {
  constructor(message: string) { super(message); this.name = 'PaddleStorageUnavailable'; }
}

/** Persistência necessária ao processador. Implementada sobre Supabase (produção) e em memória (testes). */
export interface PaddleStore {
  /**
   * Regista o evento de forma idempotente e SÓ na versão reduzida (o payload completo nunca é guardado).
   * 'done' = já processado com sucesso (ignorar); 'retry' = já recebido mas não concluído.
   * Se não for possível registar, lança PaddleStorageUnavailable (nunca recorre a outro caminho que guarde o payload completo).
   */
  beginEvent(ev: PaddleEvent): Promise<BeginOutcome>;
  finishEvent(eventId: string, error: string | null): Promise<void>;
  userIdForCustomer(paddleCustomerId: string): Promise<string | null>;
  userExists(userId: string): Promise<boolean>;
  /**
   * Liga um cliente Paddle a uma conta SEM nunca alterar uma ligação existente: 'linked' (nova), 'exists' (já era desta conta)
   * ou 'conflict' (o cliente já pertence a outra conta; nada foi alterado).
   */
  linkCustomer(userId: string, paddleCustomerId: string): Promise<'linked' | 'exists' | 'conflict'>;
  planForPrice(paddlePriceId: string): Promise<{ planId: PlanId; interval: 'month' | 'year' } | null>;
  getSubscription(paddleSubscriptionId: string): Promise<StoredSubscription | null>;
  saveSubscription(row: StoredSubscription): Promise<void>;
  saveTransaction(row: StoredTransaction): Promise<void>;
}

export type HandleResult =
  | { status: 'processed'; detail?: string }
  | { status: 'duplicate' }
  | { status: 'stale'; detail: string }
  | { status: 'ignored'; detail: string }
  /**
   * As identidades do evento não coincidem (custom_data.user_id × dono do cliente Paddle × dono da subscrição).
   * Nada foi atribuído nem alterado; o evento fica por concluir na BD (CONFLICT:…) e a Paddle pode reenviá-lo depois de resolvido.
   */
  | { status: 'conflict'; detail: string; info: ConflictInfo }
  | { status: 'error'; detail: string }
  /** armazenamento indisponível: nada foi guardado nem processado; a Paddle deve repetir (503) */
  | { status: 'unavailable'; detail: string };

export interface ConflictInfo {
  customerId: string | null;
  customUserId: string | null;
  mappedUserId: string | null;
  ownerUserId: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KNOWN_STATUS = new Set(['active', 'trialing', 'past_due', 'paused', 'canceled']);
const time = (iso: string) => Date.parse(iso);
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

export async function handlePaddleEvent(ev: PaddleEvent, store: PaddleStore): Promise<HandleResult> {
  if (!ev || typeof ev.event_id !== 'string' || typeof ev.event_type !== 'string' || !ev.data || Number.isNaN(time(ev.occurred_at))) {
    return { status: 'ignored', detail: 'malformed_event' };
  }
  let begin: BeginOutcome;
  try { begin = await store.beginEvent(ev); } catch (e) { return { status: 'unavailable', detail: e instanceof PaddleStorageUnavailable ? e.message : 'storage_error' }; }
  if (begin.result === 'done') return { status: 'duplicate' };

  try {
    let result: HandleResult;
    if (begin.erased) {
      // Sujeito eliminado: nunca se liga a uma conta nem se prolonga uma subscrição. Só se conserva o registo financeiro
      // (transação sem utilizador); tudo o resto é ignorado com 200 (sem retries da Paddle).
      result = ev.event_type.startsWith('transaction.') ? await recordErasedTransaction(ev, store) : { status: 'ignored', detail: 'erased_subject' };
    } else if (ev.event_type.startsWith('subscription.')) result = await applySubscription(ev, store);
    else if (ev.event_type.startsWith('transaction.')) result = await applyTransaction(ev, store);
    else result = { status: 'ignored', detail: `unhandled_type:${ev.event_type}` };

    await store.finishEvent(
      ev.event_id,
      result.status === 'ignored' || result.status === 'stale' ? result.detail : result.status === 'conflict' ? `CONFLICT:${result.detail}` : null,
    );
    return result;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await store.finishEvent(ev.event_id, `ERROR: ${msg}`).catch(() => {}); // fica por concluir → a Paddle volta a tentar
    return { status: 'error', detail: msg };
  }
}

/**
 * Identidade da compra. Fontes: (1) custom_data.user_id, escrito pelo NOSSO servidor ao criar a transação (só vale se for um UUID
 * de uma conta existente); (2) dono do cliente Paddle em paddle_customers; (3) dono da subscrição já guardada.
 * Se houver duas ou mais contas diferentes entre estas fontes, NÃO se escolhe nenhuma (conflito): atribuir VIP à conta errada
 * ou re-ligar um cliente em silêncio é pior do que esperar por uma verificação. `userId: null` = nenhuma fonte identifica a conta.
 */
async function resolveIdentity(
  store: PaddleStore, customerId: string | null, customRaw: unknown, ownerUserId: string | null,
): Promise<{ userId: string | null } | { conflict: string; info: ConflictInfo }> {
  const customUserId = typeof customRaw === 'string' && UUID.test(customRaw) && (await store.userExists(customRaw)) ? customRaw : null;
  const mappedUserId = customerId ? await store.userIdForCustomer(customerId) : null;
  const distinct = new Set([customUserId, mappedUserId, ownerUserId].filter((x): x is string => !!x));
  if (distinct.size > 1) {
    const code = customUserId && mappedUserId && customUserId !== mappedUserId ? 'customer_user_mismatch' : 'subscription_owner_mismatch';
    return { conflict: code, info: { customerId, customUserId, mappedUserId, ownerUserId } };
  }
  return { userId: [...distinct][0] ?? null };
}

async function applySubscription(ev: PaddleEvent, store: PaddleStore): Promise<HandleResult> {
  const d = ev.data;
  const subId = str(d.id);
  const status = str(d.status);
  const priceId = str(d.items?.[0]?.price?.id);
  if (!subId || !status || !priceId) return { status: 'ignored', detail: 'subscription_missing_fields' };

  const price = await store.planForPrice(priceId);
  if (!price) return { status: 'ignored', detail: `unknown_price:${priceId}` }; // não é um dos nossos preços: nunca concede acesso

  const existing = await store.getSubscription(subId);
  if (existing && time(ev.occurred_at) < time(existing.lastEventAt)) return { status: 'stale', detail: 'older_than_state' };

  const customerId = str(d.customer_id);
  const idn = await resolveIdentity(store, customerId, d.custom_data?.user_id, existing?.userId ?? null);
  if ('conflict' in idn) return { status: 'conflict', detail: idn.conflict, info: idn.info };
  if (!idn.userId) throw new Error('user_not_resolved');
  const userId = idn.userId;
  // O cliente Paddle liga-se ANTES de gravar a subscrição e nunca é re-apontado para outra conta.
  if (customerId && (await store.linkCustomer(userId, customerId)) === 'conflict') {
    return { status: 'conflict', detail: 'customer_user_mismatch', info: { customerId, customUserId: userId, mappedUserId: await store.userIdForCustomer(customerId), ownerUserId: existing?.userId ?? null } };
  }

  const sc = d.scheduled_change;
  const row: StoredSubscription = {
    paddleSubscriptionId: subId,
    userId,
    planId: price.planId,
    interval: price.interval,
    paddlePriceId: priceId,
    status: KNOWN_STATUS.has(status) ? status : `unknown:${status}`, // estado desconhecido → effectivePlan dá FREE
    currentPeriodStart: str(d.current_billing_period?.starts_at),
    currentPeriodEnd: str(d.current_billing_period?.ends_at),
    cancelAtPeriodEnd: sc?.action === 'cancel',
    scheduledChangeAt: str(sc?.effective_at),
    canceledAt: str(d.canceled_at),
    statusChangedAt: existing && existing.status === status ? existing.statusChangedAt : ev.occurred_at,
    lastEventAt: ev.occurred_at,
  };
  await store.saveSubscription(row);
  return { status: 'processed', detail: `${ev.event_type}→${row.status}` };
}

async function recordErasedTransaction(ev: PaddleEvent, store: PaddleStore): Promise<HandleResult> {
  const d = ev.data;
  const txnId = str(d.id);
  if (!txnId) return { status: 'ignored', detail: 'transaction_missing_id' };
  await store.saveTransaction({
    paddleTransactionId: txnId, userId: null, paddleSubscriptionId: str(d.subscription_id),
    status: str(d.status) ?? ev.event_type.replace('transaction.', ''), origin: str(d.origin),
    amount: str(d.details?.totals?.total), currencyCode: str(d.currency_code), occurredAt: ev.occurred_at,
  });
  return { status: 'processed', detail: 'erased_transaction_recorded' };
}

async function applyTransaction(ev: PaddleEvent, store: PaddleStore): Promise<HandleResult> {
  const d = ev.data;
  const txnId = str(d.id);
  if (!txnId) return { status: 'ignored', detail: 'transaction_missing_id' };
  const subId = str(d.subscription_id);
  const customerId = str(d.customer_id);

  const owner = subId ? await store.getSubscription(subId) : null;
  const idn = await resolveIdentity(store, customerId, d.custom_data?.user_id, owner?.userId ?? null);
  const conflict = 'conflict' in idn ? idn : null;
  const userId = 'conflict' in idn ? null : idn.userId; // em conflito o registo financeiro guarda-se SEM conta (nada é atribuído)

  await store.saveTransaction({
    paddleTransactionId: txnId,
    userId,
    paddleSubscriptionId: subId,
    status: str(d.status) ?? ev.event_type.replace('transaction.', ''),
    origin: str(d.origin),
    amount: str(d.details?.totals?.total),
    currencyCode: str(d.currency_code),
    occurredAt: ev.occurred_at,
  });

  if (conflict) return { status: 'conflict', detail: conflict.conflict, info: conflict.info };

  // Renovação paga: prolonga o período e recupera de past_due, mesmo que subscription.updated se atrase.
  // (billing_period existe nas renovações; o cancelado/pausado nunca é reativado por aqui.)
  if (ev.event_type === 'transaction.completed' && d.origin === 'subscription_recurring' && subId && d.billing_period?.ends_at) {
    const sub = await store.getSubscription(subId);
    if (sub && userId === sub.userId && time(ev.occurred_at) >= time(sub.lastEventAt) && (sub.status === 'active' || sub.status === 'past_due')) {
      const newEnd = str(d.billing_period.ends_at)!;
      await store.saveSubscription({
        ...sub,
        status: 'active',
        currentPeriodStart: str(d.billing_period.starts_at) ?? sub.currentPeriodStart,
        currentPeriodEnd: !sub.currentPeriodEnd || time(newEnd) > time(sub.currentPeriodEnd) ? newEnd : sub.currentPeriodEnd,
        statusChangedAt: sub.status === 'active' ? sub.statusChangedAt : ev.occurred_at,
        lastEventAt: ev.occurred_at,
      });
      return { status: 'processed', detail: 'renewal_recorded' };
    }
  }
  // transaction.payment_failed / past_due: só regista; o estado past_due vem de subscription.past_due (entidade da subscrição).
  return { status: 'processed', detail: `${ev.event_type} registado` };
}
