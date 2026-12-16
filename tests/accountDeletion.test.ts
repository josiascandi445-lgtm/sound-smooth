import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockerMessage, classifySubscription, evaluateDeletion, subjectHash, validateDeleteBody, type PaddleSubView } from '../shared/accountDeletion';

const sub = (o: Partial<PaddleSubView> = {}): PaddleSubView => ({ id: 'sub_1', status: 'active', scheduledCancel: false, periodEnd: '2027-01-10T10:00:00Z', ...o });
const ev = (o: Partial<Parameters<typeof evaluateDeletion>[0]> = {}) => evaluateDeletion({ subs: [], unverifiable: false, suspended: false, lastAdmin: false, ...o });

test('classificação: só `canceled` está terminada; cancelamento agendado continua ativo até ao fim do período', () => {
  assert.equal(classifySubscription(sub({ status: 'canceled' })), 'ended');
  assert.equal(classifySubscription(sub({ status: 'active', scheduledCancel: true })), 'cancel_scheduled');
  for (const status of ['active', 'trialing', 'past_due', 'paused', 'qualquer_coisa_nova']) assert.equal(classifySubscription(sub({ status })), 'open', status);
  // agendado mas já em atraso/pausado: continua a poder haver cobrança → aberto
  assert.equal(classifySubscription(sub({ status: 'past_due', scheduledCancel: true })), 'open');
});

test('sem subscrições (conta FREE) pode eliminar', () => { assert.deepEqual(ev(), { canDelete: true, blockers: [] }); });
test('subscrição cancelada (terminada) pode eliminar', () => { assert.equal(ev({ subs: [sub({ status: 'canceled' })] }).canDelete, true); });

test('subscrição ativa bloqueia', () => {
  const r = ev({ subs: [sub()] });
  assert.equal(r.canDelete, false);
  assert.deepEqual(r.blockers.map((b) => b.code), ['subscription_open']);
});

test('cancelamento agendado bloqueia até ao fim do período pago e indica a data', () => {
  const r = ev({ subs: [sub({ scheduledCancel: true, periodEnd: '2027-01-10T10:00:00Z' })] });
  assert.equal(r.canDelete, false);
  assert.deepEqual(r.blockers, [{ code: 'subscription_cancel_scheduled', until: '2027-01-10T10:00:00Z' }]);
  assert.match(blockerMessage(r.blockers[0], () => '10 jan 2027'), /10 jan 2027/);
  assert.match(blockerMessage(r.blockers[0]), /Mantém o VIP/);
});

test('várias subscrições: basta uma aberta para bloquear; a data é a mais tardia', () => {
  const r = ev({ subs: [sub({ id: 'a', status: 'canceled' }), sub({ id: 'b' }), sub({ id: 'c', scheduledCancel: true, periodEnd: '2027-02-01T00:00:00Z' }), sub({ id: 'd', scheduledCancel: true, periodEnd: '2027-03-01T00:00:00Z' })] });
  assert.deepEqual(r.blockers.map((b) => b.code), ['subscription_open', 'subscription_cancel_scheduled']);
  assert.equal(r.blockers[1].until, '2027-03-01T00:00:00Z');
});

test('falha ao verificar a cobrança bloqueia (falha em segurança); suspensa e último admin também', () => {
  assert.deepEqual(ev({ unverifiable: true }).blockers.map((b) => b.code), ['billing_unverifiable']);
  assert.deepEqual(ev({ suspended: true }).blockers.map((b) => b.code), ['account_suspended']);
  assert.deepEqual(ev({ lastAdmin: true }).blockers.map((b) => b.code), ['last_admin']);
});

test('pedido: exige palavra-passe e a palavra de confirmação ELIMINAR', () => {
  assert.deepEqual(validateDeleteBody({ password: 'x', confirm: 'ELIMINAR' }), { ok: true, password: 'x' });
  assert.deepEqual(validateDeleteBody({ password: 'x', confirm: ' ELIMINAR ' }), { ok: true, password: 'x' });
  assert.deepEqual(validateDeleteBody({ password: 'x', confirm: 'eliminar' }), { ok: false, error: 'bad_confirmation' });
  assert.deepEqual(validateDeleteBody({ password: 'x' }), { ok: false, error: 'bad_confirmation' });
  for (const b of [null, {}, { confirm: 'ELIMINAR' }, { password: '', confirm: 'ELIMINAR' }, { password: 5, confirm: 'ELIMINAR' }, { password: 'x'.repeat(300), confirm: 'ELIMINAR' }]) assert.deepEqual(validateDeleteBody(b), { ok: false, error: 'bad_request' }, JSON.stringify(b));
});

test('identificador do registo é SHA-256 hex (64) e não contém o id', async () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const h = await subjectHash(id);
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.ok(!h.includes(id));
  assert.equal(h, await subjectHash(id));
  assert.notEqual(h, await subjectHash('22222222-2222-4222-8222-222222222222'));
});
