import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PaddleApiError, assertKeyMatchesEnv, createCheckoutTransaction, createPortalSession, paddleBaseUrl } from '../shared/paddleApi';

const SBX = 'pdl_sdbx_apikey_test123';
const LIVE = 'pdl_live_apikey_test123';

function fakeFetch(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { fn, calls };
}

test('URLs base por ambiente', () => {
  assert.equal(paddleBaseUrl('sandbox'), 'https://sandbox-api.paddle.com');
  assert.equal(paddleBaseUrl('live'), 'https://api.paddle.com');
});

test('chave de um ambiente nunca é aceite no outro', () => {
  assert.doesNotThrow(() => assertKeyMatchesEnv('sandbox', SBX));
  assert.doesNotThrow(() => assertKeyMatchesEnv('live', LIVE));
  assert.throws(() => assertKeyMatchesEnv('live', SBX));
  assert.throws(() => assertKeyMatchesEnv('sandbox', LIVE));
});

test('checkout: transação criada no servidor com preço e utilizador definidos aqui', async () => {
  const { fn, calls } = fakeFetch(201, { data: { id: 'txn_abc' } });
  const r = await createCheckoutTransaction({ env: 'sandbox', apiKey: SBX, fetchFn: fn }, { priceId: 'pri_1', userId: 'u-1' });
  assert.equal(r.id, 'txn_abc');
  assert.equal(calls[0].url, 'https://sandbox-api.paddle.com/transactions');
  assert.equal((calls[0].init.headers as Record<string, string>).authorization, `Bearer ${SBX}`);
  const body = JSON.parse(calls[0].init.body as string);
  assert.deepEqual(body.items, [{ price_id: 'pri_1', quantity: 1 }]);
  assert.deepEqual(body.custom_data, { user_id: 'u-1' });
  assert.equal('customer_id' in body, false);
});

test('checkout: reutiliza o cliente Paddle já associado ao utilizador', async () => {
  const { fn, calls } = fakeFetch(201, { data: { id: 'txn_abc' } });
  await createCheckoutTransaction({ env: 'live', apiKey: LIVE, fetchFn: fn }, { priceId: 'pri_1', userId: 'u-1', customerId: 'ctm_9' });
  assert.equal(calls[0].url, 'https://api.paddle.com/transactions');
  assert.equal(JSON.parse(calls[0].init.body as string).customer_id, 'ctm_9');
});

test('chave do ambiente errado falha antes de qualquer pedido de rede', async () => {
  const { fn, calls } = fakeFetch(201, { data: { id: 'x' } });
  await assert.rejects(createCheckoutTransaction({ env: 'live', apiKey: SBX, fetchFn: fn }, { priceId: 'p', userId: 'u' }));
  assert.equal(calls.length, 0);
});

test('erros da API viram PaddleApiError com código e estado', async () => {
  const { fn } = fakeFetch(400, { error: { code: 'invalid_field', detail: 'items inválidos' } });
  await assert.rejects(
    createCheckoutTransaction({ env: 'sandbox', apiKey: SBX, fetchFn: fn }, { priceId: 'p', userId: 'u' }),
    (e: unknown) => e instanceof PaddleApiError && e.status === 400 && e.code === 'invalid_field',
  );
});

test('portal: devolve links geral, cancelar e método de pagamento', async () => {
  const { fn, calls } = fakeFetch(201, {
    data: { urls: { general: { overview: 'https://portal/overview' }, subscriptions: [{ id: 'sub_1', cancel_subscription: 'https://portal/cancel', update_subscription_payment_method: 'https://portal/pay' }] } },
  });
  const r = await createPortalSession({ env: 'sandbox', apiKey: SBX, fetchFn: fn }, { customerId: 'ctm_1', subscriptionIds: ['sub_1'] });
  assert.deepEqual(r, { overview: 'https://portal/overview', cancel: 'https://portal/cancel', updatePaymentMethod: 'https://portal/pay' });
  assert.equal(calls[0].url, 'https://sandbox-api.paddle.com/customers/ctm_1/portal-sessions');
  assert.deepEqual(JSON.parse(calls[0].init.body as string), { subscription_ids: ['sub_1'] });
});
