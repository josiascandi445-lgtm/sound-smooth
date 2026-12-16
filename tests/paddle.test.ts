import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handlePaddleEvent, verifyPaddleSignature } from '../shared/paddle';
import { DEFAULT_PLANS, entitlementsFor, type SubscriptionState } from '../shared/entitlements';
import { MemoryStore, OTHER_USER, PRICE_MONTH, PRICE_YEAR, SECRET, USER, header, subEvent, txnEvent } from './helpers';

const state = (s: MemoryStore, u = USER): SubscriptionState[] =>
  s.forUser(u).map((x) => ({ status: x.status, currentPeriodEnd: x.currentPeriodEnd, statusChangedAt: x.statusChangedAt }));
const planAt = (s: MemoryStore, iso: string, u = USER) => entitlementsFor(state(s, u), new Date(iso), DEFAULT_PLANS).plan;

/* ------------------------------- assinatura ------------------------------- */

const BODY = '{"event_id":"evt_x","event_type":"subscription.created"}';
const TS = 1_800_000_000;

test('assinatura válida é aceite', async () => {
  assert.deepEqual(await verifyPaddleSignature(BODY, header(BODY, TS), SECRET, { nowSec: TS }), { ok: true });
});
test('corpo alterado (mesmo só espaço) é rejeitado', async () => {
  const r = await verifyPaddleSignature(BODY + ' ', header(BODY, TS), SECRET, { nowSec: TS });
  assert.deepEqual(r, { ok: false, reason: 'mismatch' });
});
test('segredo errado é rejeitado', async () => {
  const r = await verifyPaddleSignature(BODY, header(BODY, TS, 'outro'), SECRET, { nowSec: TS });
  assert.equal(r.ok, false);
});
test('timestamp fora da tolerância de 5 s é rejeitado (passado e futuro)', async () => {
  assert.deepEqual(await verifyPaddleSignature(BODY, header(BODY, TS), SECRET, { nowSec: TS + 6 }), { ok: false, reason: 'timestamp' });
  assert.deepEqual(await verifyPaddleSignature(BODY, header(BODY, TS), SECRET, { nowSec: TS - 6 }), { ok: false, reason: 'timestamp' });
  assert.equal((await verifyPaddleSignature(BODY, header(BODY, TS), SECRET, { nowSec: TS + 5 })).ok, true);
});
test('cabeçalho ausente, malformado, sem segredo e h1 inválido', async () => {
  assert.deepEqual(await verifyPaddleSignature(BODY, null, SECRET, { nowSec: TS }), { ok: false, reason: 'missing_header' });
  assert.deepEqual(await verifyPaddleSignature(BODY, 'lixo', SECRET, { nowSec: TS }), { ok: false, reason: 'bad_header' });
  assert.deepEqual(await verifyPaddleSignature(BODY, header(BODY, TS), undefined, { nowSec: TS }), { ok: false, reason: 'no_secret' });
  assert.equal((await verifyPaddleSignature(BODY, `ts=${TS};h1=zz`, SECRET, { nowSec: TS })).ok, false);
});
test('rotação de segredo: vários h1, basta um válido', async () => {
  const good = header(BODY, TS).split(';')[1];
  assert.equal((await verifyPaddleSignature(BODY, `ts=${TS};h1=${'0'.repeat(64)};${good}`, SECRET, { nowSec: TS })).ok, true);
});

/* ---------------------- os 8 fluxos obrigatórios (lógica) ---------------------- */

test('1. compra VIP mensal ativa o VIP só pelo evento verificado', async () => {
  const s = new MemoryStore();
  assert.equal(planAt(s, '2026-12-10T12:00:00Z'), 'free'); // sem eventos nada muda
  const r = await handlePaddleEvent(subEvent('subscription.created', '2026-12-10T10:00:01Z'), s);
  assert.equal(r.status, 'processed');
  await handlePaddleEvent(txnEvent('transaction.completed', '2026-12-10T10:00:02Z'), s);
  const sub = s.subs.get('sub_1')!;
  assert.equal(sub.planId, 'vip');
  assert.equal(sub.interval, 'month');
  assert.equal(sub.userId, USER);
  assert.equal(s.customers.get('ctm_1'), USER); // cliente Paddle ligado à conta
  assert.equal(planAt(s, '2026-12-10T12:00:00Z'), 'vip');
  assert.equal(s.txns.size, 1);
});

test('2. compra VIP anual ativa o VIP com intervalo anual', async () => {
  const s = new MemoryStore();
  await handlePaddleEvent(subEvent('subscription.created', '2026-12-10T10:00:01Z', { id: 'sub_y', price: PRICE_YEAR, end: '2027-12-10T10:00:00Z' }), s);
  assert.equal(s.subs.get('sub_y')!.interval, 'year');
  assert.equal(planAt(s, '2027-06-01T00:00:00Z'), 'vip');
});

test('3. ativação automática: preço desconhecido, utilizador inexistente ou estado estranho NÃO concedem VIP', async () => {
  const s = new MemoryStore();
  const a = await handlePaddleEvent(subEvent('subscription.created', '2026-12-10T10:00:00Z', { price: 'pri_outro' }), s);
  assert.equal(a.status, 'ignored');
  assert.equal(s.subs.size, 0);
  const b = await handlePaddleEvent(subEvent('subscription.created', '2026-12-10T10:00:00Z', { id: 'sub_2', userId: '99999999-9999-4999-8999-999999999999' }), s);
  assert.equal(b.status, 'error'); // utilizador não existe: falha e a Paddle volta a tentar
  assert.equal(s.subs.size, 0);
  await handlePaddleEvent(subEvent('subscription.created', '2026-12-10T10:00:00Z', { id: 'sub_3', status: 'weird' }), s);
  assert.equal(planAt(s, '2026-12-10T12:00:00Z'), 'free');
});

test('4. renovação: subscription.updated e transaction.completed prolongam o período', async () => {
  const s = new MemoryStore();
  await handlePaddleEvent(subEvent('subscription.created', '2026-12-10T10:00:00Z'), s);
  await handlePaddleEvent(subEvent('subscription.updated', '2027-01-10T10:00:05Z', { start: '2027-01-10T10:00:00Z', end: '2027-02-10T10:00:00Z' }), s);
  assert.equal(s.subs.get('sub_1')!.currentPeriodEnd, '2027-02-10T10:00:00Z');
  assert.equal(planAt(s, '2027-02-01T00:00:00Z'), 'vip');
  // só chegou a transação da renovação seguinte (subscription.updated atrasado ou perdido)
  const r = await handlePaddleEvent(txnEvent('transaction.completed', '2027-02-10T10:00:03Z', { origin: 'subscription_recurring', start: '2027-02-10T10:00:00Z', end: '2027-03-10T10:00:00Z' }), s);
  assert.deepEqual(r, { status: 'processed', detail: 'renewal_recorded' });
  assert.equal(s.subs.get('sub_1')!.currentPeriodEnd, '2027-03-10T10:00:00Z');
  assert.equal(planAt(s, '2027-03-01T00:00:00Z'), 'vip');
});

test('5. cancelamento agendado mantém VIP até ao fim do período; depois subscription.canceled → FREE', async () => {
  const s = new MemoryStore();
  await handlePaddleEvent(subEvent('subscription.created', '2026-12-10T10:00:00Z'), s);
  await handlePaddleEvent(subEvent('subscription.updated', '2026-12-20T09:00:00Z', { cancel: true }), s);
  const sub = s.subs.get('sub_1')!;
  assert.equal(sub.cancelAtPeriodEnd, true);
  assert.equal(sub.status, 'active');
  assert.equal(planAt(s, '2027-01-05T00:00:00Z'), 'vip'); // ainda pago
  await handlePaddleEvent(subEvent('subscription.canceled', '2027-01-10T10:00:00Z', { status: 'canceled', cancel: false, canceledAt: '2027-01-10T10:00:00Z' }), s);
  assert.equal(s.subs.get('sub_1')!.status, 'canceled');
  assert.equal(planAt(s, '2027-01-10T10:00:01Z'), 'free');
});

test('6. pagamento falhado: past_due mantém VIP no prazo de tolerância e depois FREE; pagar recupera', async () => {
  const s = new MemoryStore();
  await handlePaddleEvent(subEvent('subscription.created', '2026-12-10T10:00:00Z'), s);
  const f = await handlePaddleEvent(txnEvent('transaction.payment_failed', '2027-01-10T10:00:10Z', { status: 'past_due', origin: 'subscription_recurring' }), s);
  assert.equal(f.status, 'processed');
  assert.equal(s.subs.get('sub_1')!.status, 'active'); // payment_failed só regista; o estado vem da subscrição
  await handlePaddleEvent(subEvent('subscription.past_due', '2027-01-10T10:00:11Z', { status: 'past_due' }), s);
  assert.equal(s.subs.get('sub_1')!.status, 'past_due');
  assert.equal(planAt(s, '2027-01-13T00:00:00Z'), 'vip'); // dentro dos 5 dias
  assert.equal(planAt(s, '2027-01-16T10:00:00Z'), 'free'); // fora do prazo
  // utilizador atualiza o cartão e a renovação é paga
  await handlePaddleEvent(txnEvent('transaction.completed', '2027-01-17T09:00:00Z', { origin: 'subscription_recurring', start: '2027-01-17T09:00:00Z', end: '2027-02-17T09:00:00Z' }), s);
  assert.equal(s.subs.get('sub_1')!.status, 'active');
  assert.equal(planAt(s, '2027-01-18T00:00:00Z'), 'vip');
});

test('7. expiração: canceled imediato e também active sem renovações (webhooks perdidos) acabam em FREE', async () => {
  const s = new MemoryStore();
  await handlePaddleEvent(subEvent('subscription.created', '2026-12-10T10:00:00Z'), s);
  assert.equal(planAt(s, '2027-01-12T00:00:00Z'), 'vip'); // dentro da tolerância de 3 dias
  assert.equal(planAt(s, '2027-01-20T00:00:00Z'), 'free'); // renovação nunca chegou
});

test('8. regresso ao FREE e nova subscrição volta a VIP', async () => {
  const s = new MemoryStore();
  await handlePaddleEvent(subEvent('subscription.created', '2026-12-10T10:00:00Z'), s);
  await handlePaddleEvent(subEvent('subscription.canceled', '2026-12-15T10:00:00Z', { status: 'canceled' }), s);
  assert.equal(planAt(s, '2026-12-16T00:00:00Z'), 'free');
  await handlePaddleEvent(subEvent('subscription.created', '2027-02-01T10:00:00Z', { id: 'sub_new', start: '2027-02-01T10:00:00Z', end: '2027-03-01T10:00:00Z' }), s);
  assert.equal(planAt(s, '2027-02-02T00:00:00Z'), 'vip');
  assert.equal(s.forUser(USER).length, 2);
});

/* --------------------------- robustez e segurança --------------------------- */

test('idempotência: o mesmo evento duas vezes não altera nada', async () => {
  const s = new MemoryStore();
  const ev = subEvent('subscription.created', '2026-12-10T10:00:00Z');
  assert.equal((await handlePaddleEvent(ev, s)).status, 'processed');
  const before = JSON.stringify([...s.subs.values()]);
  assert.equal((await handlePaddleEvent(ev, s)).status, 'duplicate');
  assert.equal(JSON.stringify([...s.subs.values()]), before);
});

test('falha a meio: não fica marcado como concluído e a nova tentativa da Paddle é processada', async () => {
  const s = new MemoryStore();
  const ev = subEvent('subscription.created', '2026-12-10T10:00:00Z');
  s.failNextSave = true;
  assert.equal((await handlePaddleEvent(ev, s)).status, 'error');
  assert.equal(planAt(s, '2026-12-10T12:00:00Z'), 'free');
  assert.equal((await handlePaddleEvent(ev, s)).status, 'processed'); // retry
  assert.equal(planAt(s, '2026-12-10T12:00:00Z'), 'vip');
});

test('fora de ordem: um evento antigo não ressuscita uma subscrição cancelada', async () => {
  const s = new MemoryStore();
  await handlePaddleEvent(subEvent('subscription.created', '2026-12-10T10:00:00Z'), s);
  await handlePaddleEvent(subEvent('subscription.canceled', '2026-12-15T10:00:00Z', { status: 'canceled' }), s);
  const late = await handlePaddleEvent(subEvent('subscription.updated', '2026-12-12T10:00:00Z', { status: 'active' }), s);
  assert.equal(late.status, 'stale');
  assert.equal(s.subs.get('sub_1')!.status, 'canceled');
  assert.equal(planAt(s, '2026-12-16T00:00:00Z'), 'free');
});

test('fora de ordem: a transação de renovação antiga não reativa subscrição cancelada', async () => {
  const s = new MemoryStore();
  await handlePaddleEvent(subEvent('subscription.created', '2026-12-10T10:00:00Z'), s);
  await handlePaddleEvent(subEvent('subscription.canceled', '2026-12-15T10:00:00Z', { status: 'canceled' }), s);
  await handlePaddleEvent(txnEvent('transaction.completed', '2026-12-12T10:00:00Z', { origin: 'subscription_recurring', end: '2027-02-10T10:00:00Z' }), s);
  assert.equal(s.subs.get('sub_1')!.status, 'canceled');
});

test('a ligação cliente↔utilizador criada no servidor prevalece sobre custom_data', async () => {
  const s = new MemoryStore();
  s.customers.set('ctm_1', USER);
  await handlePaddleEvent(subEvent('subscription.created', '2026-12-10T10:00:00Z', { userId: OTHER_USER }), s);
  assert.equal(s.subs.get('sub_1')!.userId, USER);
  assert.equal(planAt(s, '2026-12-10T12:00:00Z', OTHER_USER), 'free');
});

test('eventos desconhecidos ou malformados são ignorados sem erro', async () => {
  const s = new MemoryStore();
  const a = await handlePaddleEvent({ event_id: 'e1', event_type: 'product.updated', occurred_at: '2026-12-10T10:00:00Z', data: {} }, s);
  assert.equal(a.status, 'ignored');
  const b = await handlePaddleEvent({ event_id: 'e2', event_type: 'subscription.created', occurred_at: 'não-é-data', data: {} } as never, s);
  assert.equal(b.status, 'ignored');
});

test('pausada não dá VIP', async () => {
  const s = new MemoryStore();
  await handlePaddleEvent(subEvent('subscription.created', '2026-12-10T10:00:00Z'), s);
  await handlePaddleEvent(subEvent('subscription.paused', '2026-12-11T10:00:00Z', { status: 'paused' }), s);
  assert.equal(planAt(s, '2026-12-12T00:00:00Z'), 'free');
});

test('o mapeamento preço→plano vem da configuração: mudar de preço não muda a lógica', async () => {
  const s = new MemoryStore();
  s.prices['pri_novo_mensal'] = { planId: 'vip', interval: 'month' }; // novo preço ($6,99, por exemplo)
  await handlePaddleEvent(subEvent('subscription.created', '2026-12-10T10:00:00Z', { price: 'pri_novo_mensal' }), s);
  assert.equal(planAt(s, '2026-12-10T12:00:00Z'), 'vip');
  assert.equal(s.subs.get('sub_1')!.paddlePriceId, 'pri_novo_mensal');
  void PRICE_MONTH;
});

/* ---- sujeitos eliminados, armazenamento indisponível e isolamento (migração 0004) ---- */
import { PaddleStorageUnavailable } from '../shared/paddle';

test('cliente eliminado: subscription.* é ignorada com 200 (sem erro, sem retries) e nunca cria ligação nem subscrição', async () => {
  const s = new MemoryStore(); s.erasedCustomers.add('ctm_1');
  for (const type of ['subscription.created', 'subscription.updated', 'subscription.canceled']) {
    const r = await handlePaddleEvent(subEvent(type, '2026-12-10T10:00:01Z'), s);
    assert.deepEqual(r, { status: 'ignored', detail: 'erased_subject' }, type);
  }
  assert.equal(s.subs.size, 0); assert.equal(s.customers.size, 0);
  assert.ok([...s.events.values()].every((e) => e.processed), 'concluídos: a Paddle não repete');
});

test('cliente eliminado: transaction.* guarda só o registo financeiro, SEM utilizador, mesmo que custom_data aponte para uma conta viva', async () => {
  const s = new MemoryStore(); s.erasedCustomers.add('ctm_1');
  s.customers.set('ctm_1', USER); // associação nova posterior: um evento ANTIGO atrasado não pode ser atribuído a ela
  const ev = txnEvent('transaction.completed', '2026-12-10T10:00:02Z', { origin: 'subscription_recurring', end: '2027-01-10T00:00:00Z' });
  const r = await handlePaddleEvent(ev, s);
  assert.deepEqual(r, { status: 'processed', detail: 'erased_transaction_recorded' });
  const t = [...s.txns.values()][0];
  assert.equal(t.userId, null);
  assert.equal(s.subs.size, 0, 'sem renovação nem alteração de subscrições');
});

test('um evento erased repetido (retry) mantém-se erased e não é reprocessado como novo', async () => {
  const s = new MemoryStore(); s.erasedCustomers.add('ctm_1');
  const ev = subEvent('subscription.updated', '2026-12-10T10:00:01Z');
  await handlePaddleEvent(ev, s);
  assert.equal((await handlePaddleEvent(ev, s)).status, 'duplicate');
});

test('isolamento: eventos de outro cliente continuam a sincronizar normalmente com um cliente eliminado em paralelo', async () => {
  const s = new MemoryStore(); s.erasedCustomers.add('ctm_gone');
  await handlePaddleEvent(subEvent('subscription.created', '2026-12-10T10:00:01Z', { customer: 'ctm_gone', id: 'sub_gone' }), s);
  const r = await handlePaddleEvent(subEvent('subscription.created', '2026-12-10T10:00:02Z', { customer: 'ctm_1', id: 'sub_ok', userId: USER }), s);
  assert.equal(r.status, 'processed');
  assert.equal(s.forUser(USER).length, 1);
  assert.equal(s.subs.has('sub_gone'), false);
});

test('armazenamento indisponível: unavailable, nada processado nem guardado (a Paddle repete)', async () => {
  const s = new MemoryStore(); s.storageDown = true;
  for (const type of ['subscription.created', 'transaction.completed', 'customer.updated']) {
    const ev = type.startsWith('sub') ? subEvent(type, '2026-12-10T10:00:01Z') : txnEvent(type, '2026-12-10T10:00:01Z');
    const r = await handlePaddleEvent(ev, s);
    assert.deepEqual(r, { status: 'unavailable', detail: 'migration_missing' }, type);
  }
  assert.equal(s.subs.size + s.txns.size + s.events.size + s.customers.size, 0);
  // recuperado: o mesmo evento é agora processado (retry da Paddle)
  s.storageDown = false;
  assert.equal((await handlePaddleEvent(subEvent('subscription.created', '2026-12-10T10:00:01Z'), s)).status, 'processed');
  void PaddleStorageUnavailable;
});
