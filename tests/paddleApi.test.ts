import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PaddleApiError, assertKeyMatchesEnv, classifyPaddleError, createCheckoutTransaction, createPortalSession, describePaddleFailure, paddleBaseUrl, sanitizeForLog } from '../shared/paddleApi';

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

const cfgOf = (fetchFn: typeof fetch, apiKey = SBX) => ({ env: 'sandbox' as const, apiKey, fetchFn });
const args = { priceId: 'pri_01abc', userId: '11111111-1111-1111-1111-111111111111' };
const errBody = (code: string, detail: string, extra: object = {}) => ({ error: { type: 'request_error', code, detail, ...extra }, meta: { request_id: 'req_123' } });
const catchErr = async (p: Promise<unknown>) => { try { await p; } catch (e) { return e; } throw new Error('devia falhar'); };

test('erros: cada resposta da Paddle é classificada pela origem', async () => {
  const cases: [number, string, string][] = [
    [400, 'transaction_default_checkout_url_not_set', 'configuration'],
    [400, 'transaction_checkout_url_domain_is_not_approved', 'configuration'],
    [400, 'invalid_field', 'validation'],
    [401, 'authentication_failed', 'authentication'],
    [403, 'forbidden', 'permission'],
    [404, 'not_found', 'not_found'],
    [429, 'too_many_requests', 'rate_limit'],
    [500, 'internal_error', 'server'],
  ];
  for (const [status, code, kind] of cases) {
    const { fn } = fakeFetch(status, errBody(code, 'x'));
    const e = (await catchErr(createCheckoutTransaction(cfgOf(fn), args))) as PaddleApiError;
    assert.equal(e.kind, kind, `${status} ${code}`);
    assert.equal(e.status, status);
    assert.equal(e.code, code);
    assert.equal(e.meta.requestId, 'req_123');
  }
  assert.equal(classifyPaddleError(418), 'unknown');
});

test('erros: validação guarda os campos recusados', async () => {
  const { fn } = fakeFetch(400, errBody('invalid_field', 'Invalid request', { errors: [{ field: 'items[0].price_id', message: 'Price not found' }] }));
  const e = (await catchErr(createCheckoutTransaction(cfgOf(fn), args))) as PaddleApiError;
  assert.deepEqual(e.meta.fieldErrors, [{ field: 'items[0].price_id', detail: 'Price not found' }]);
});

test('erros: falha de rede é distinguida e não mostra a chave', async () => {
  const fn = (async () => { throw new TypeError('fetch failed Bearer ' + SBX); }) as unknown as typeof fetch;
  const e = (await catchErr(createCheckoutTransaction(cfgOf(fn), args))) as PaddleApiError;
  assert.equal(e.kind, 'network');
  assert.equal(e.code, 'network_error');
  assert.ok(!e.message.includes(SBX));
});

test('erros: resposta não JSON (por exemplo página HTML de um proxy) fica identificada', async () => {
  const fn = (async () => new Response('<html>Bad gateway</html>', { status: 502 })) as unknown as typeof fetch;
  const e = (await catchErr(createCheckoutTransaction(cfgOf(fn), args))) as PaddleApiError;
  assert.equal(e.code, 'non_json_response');
  assert.equal(e.kind, 'server');
  assert.match(e.message, /502/);
});

test('erros: 200 sem data não é tratado como sucesso', async () => {
  const { fn } = fakeFetch(200, { meta: {} });
  const e = (await catchErr(createCheckoutTransaction(cfgOf(fn), args))) as PaddleApiError;
  assert.equal(e.code, 'empty_response');
});

test('configuração: chave do ambiente errado, token de cliente ou com espaços falham antes de qualquer pedido', async () => {
  let called = 0;
  const fn = (async () => { called++; return new Response('{}'); }) as unknown as typeof fetch;
  for (const key of [LIVE, 'test_0123456789abcdef0123456789a', SBX + '\n', ' ' + SBX]) {
    const e = (await catchErr(createCheckoutTransaction(cfgOf(fn, key), args))) as PaddleApiError;
    assert.equal(e.kind, 'configuration', key);
    assert.match(e.code ?? '', /^api_key_(env_mismatch|malformed)$/);
  }
  assert.equal(called, 0);
});

test('live: a mesma lógica serve o ambiente live e usa o endpoint live', async () => {
  const { fn, calls } = fakeFetch(201, { data: { id: 'txn_live' } });
  await createCheckoutTransaction({ env: 'live', apiKey: LIVE, fetchFn: fn }, args);
  assert.equal(calls[0].url, 'https://api.paddle.com/transactions');
  const e = (await catchErr(createCheckoutTransaction({ env: 'live', apiKey: SBX, fetchFn: fn }, args))) as PaddleApiError;
  assert.equal(e.code, 'api_key_env_mismatch');
});

test('portal: os erros da Paddle também são classificados', async () => {
  const { fn } = fakeFetch(404, errBody('not_found', 'Customer not found'));
  const e = (await catchErr(createPortalSession(cfgOf(fn), { customerId: 'ctm_1', subscriptionIds: [] }))) as PaddleApiError;
  assert.equal(e.kind, 'not_found');
});

test('logs: nenhum segredo nem dado pessoal sai no registo nem na resposta ao browser', () => {
  const nasty = `Bearer ${SBX} chave ${SBX} token test_0123456789abcdef0123456789 ana@exemplo.pt user 11111111-1111-1111-1111-111111111111`;
  const e = new PaddleApiError(400, 'invalid_field', nasty, { requestId: 'req_9', fieldErrors: [{ field: 'customer.email', detail: 'ana@exemplo.pt inválido' }] });
  const f = describePaddleFailure(e);
  const all = JSON.stringify(f);
  for (const bad of [SBX, 'apikey_test123', 'ana@exemplo.pt', '11111111-1111', 'test_0123456789abcdef']) assert.ok(!all.includes(bad), `vazou: ${bad}`);
  assert.equal(f.log.status, 400);
  assert.equal(f.log.code, 'invalid_field');
  assert.equal(f.log.requestId, 'req_9');
  // a resposta ao browser só leva códigos, nunca o texto livre da Paddle
  assert.deepEqual(Object.keys(f.reason).sort(), ['code', 'kind', 'requestId', 'status']);
  assert.ok(!JSON.stringify(f.reason).includes('Bearer'));
});

test('logs: erros que não são da Paddle ficam identificados como internos', () => {
  const f = describePaddleFailure(new TypeError('Illegal invocation'));
  assert.equal(f.reason.code, 'internal_error');
  assert.equal(f.log.errorName, 'TypeError');
  assert.equal(sanitizeForLog('a'.repeat(1000)).length, 300);
});
