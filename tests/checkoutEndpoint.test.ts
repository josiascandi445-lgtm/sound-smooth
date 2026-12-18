import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost as checkout } from '../functions/api/billing/checkout';
import { onRequestPost as portal } from '../functions/api/billing/portal';
import type { Env } from '../functions/_lib/env';

const KEY = 'pdl_sdbx_apikey_SEGREDO123456';
const UID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const ENV: Env = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'sb_publishable_x', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_x', PADDLE_ENV: 'sandbox', PADDLE_API_KEY: KEY };
const real = globalThis.fetch;
const realErr = console.error;
afterEach(() => { globalThis.fetch = real; console.error = realErr; });

type Paddle = { status: number; body: unknown } | 'throw';
type PCust = { id: string; email: string; status?: string };
function setup(paddle: Paddle, opts: { customer?: boolean; paddleCustomers?: PCust[]; owners?: Record<string, string>; createConflict?: boolean } = {}) {
  const sent: { path: string; body: Record<string, unknown> | null }[] = [];
  const logs: string[] = [];
  console.error = (...a: unknown[]) => { logs.push(a.map(String).join(' ')); };
  const paddleCalls: string[] = [];
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s });
    if (url.pathname === '/auth/v1/user') return json({ id: UID, email: 'maria@exemplo.com', email_confirmed_at: '2026-01-01T00:00:00Z', user_metadata: { name: 'Maria' } });
    if (url.hostname === 'sandbox-api.paddle.com') {
      paddleCalls.push(`${init?.method} ${url.pathname}`);
      const b = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
      sent.push({ path: url.pathname + url.search, body: b });
      if (url.pathname === '/customers' && init?.method === 'GET') {
        const e = (url.searchParams.get('email') ?? '').toLowerCase();
        return json({ data: (opts.paddleCustomers ?? []).filter((c) => c.email.toLowerCase() === e) });
      }
      if (url.pathname === '/customers' && init?.method === 'POST') {
        if (opts.createConflict) return json({ error: { code: 'customer_already_exists', detail: 'conflict' } }, 409);
        return json({ data: { id: 'ctm_new', email: (b as { email: string }).email, status: 'active' } }, 201);
      }
      if (paddle === 'throw') throw new TypeError('fetch failed');
      return json(paddle.body, paddle.status);
    }
    const table = url.pathname.replace('/rest/v1/', '');
    if (table === 'plan_prices') return json([{ paddle_price_id: 'pri_01m9rh4y49a7cpezjqbww8r0kc' }]);
    if (table === 'paddle_customers') {
      const q = url.searchParams.get('paddle_customer_id');
      if (q) { const id = q.replace('eq.', ''); return json(opts.owners?.[id] ? [{ user_id: opts.owners[id] }] : []); }
      return json(opts.customer ? [{ paddle_customer_id: 'ctm_1' }] : []);
    }
    if (table === 'profiles') return json([{ name: 'Maria', status: 'active' }]);
    return json([]);
  }) as typeof fetch;
  return { logs, paddleCalls, sent };
}
const req = (path: string, body: unknown) => new Request(`https://a.test${path}`, { method: 'POST', headers: { authorization: 'Bearer good', 'content-type': 'application/json' }, body: JSON.stringify(body) });
const doCheckout = async (env = ENV) => (await checkout({ request: req('/api/billing/checkout', { interval: 'month' }), env } as never)) as Response;
const doPortal = async () => (await portal({ request: req('/api/billing/portal', { intent: 'overview' }), env: ENV } as never)) as Response;

test('checkout: sucesso devolve o id da transação criada na Paddle Sandbox', async () => {
  const { paddleCalls } = setup({ status: 201, body: { data: { id: 'txn_01abc' } } });
  const r = await doCheckout();
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { transactionId: 'txn_01abc' });
  assert.deepEqual(paddleCalls, ['GET /customers', 'POST /customers', 'POST /transactions']);
});

const txnBody = (sent: { path: string; body: Record<string, unknown> | null }[]) => sent.find((x) => x.path === '/transactions')!.body!;

test('checkout: o e-mail é o da conta autenticada; a transação leva o customer_id e custom_data.user_id do servidor', async () => {
  const { sent } = setup({ status: 201, body: { data: { id: 'txn_1' } } });
  const r = await checkout({ request: req('/api/billing/checkout', { interval: 'month', email: 'bugoriginal4@gmail.com', customerId: 'ctm_outro', userId: 'x' }), env: ENV } as never) as Response;
  assert.equal(r.status, 200);
  const find = sent.find((x) => x.path.startsWith('/customers?'))!;
  assert.equal(new URL('https://x' + find.path).searchParams.get('email'), 'maria@exemplo.com');
  assert.equal((sent.find((x) => x.path === '/customers' && x.body)!.body as { email: string }).email, 'maria@exemplo.com');
  const t = txnBody(sent);
  assert.equal(t.customer_id, 'ctm_new');
  assert.deepEqual(t.custom_data, { user_id: UID });
  assert.ok(!JSON.stringify(sent).includes('bugoriginal4') && !JSON.stringify(sent).includes('ctm_outro'), 'valores do browser ignorados');
});

test('checkout: cliente Paddle existente com o e-mail da conta e sem dono é reutilizado (sem criar outro)', async () => {
  const { sent, paddleCalls } = setup({ status: 201, body: { data: { id: 'txn_1' } } }, { paddleCustomers: [{ id: 'ctm_7', email: 'Maria@Exemplo.com' }] });
  assert.equal((await doCheckout()).status, 200);
  assert.deepEqual(paddleCalls, ['GET /customers', 'POST /transactions']);
  assert.equal(txnBody(sent).customer_id, 'ctm_7');
});

test('checkout: conta com cliente já ligado usa esse cliente (não consulta e-mails na Paddle)', async () => {
  const { sent, paddleCalls } = setup({ status: 201, body: { data: { id: 'txn_1' } } }, { customer: true });
  assert.equal((await doCheckout()).status, 200);
  assert.deepEqual(paddleCalls, ['POST /transactions']);
  assert.equal(txnBody(sent).customer_id, 'ctm_1');
});

test('checkout: se o cliente com o e-mail desta conta pertence a OUTRA conta, recusa e não cria transação', async () => {
  const { paddleCalls, logs } = setup({ status: 201, body: { data: { id: 'txn_1' } } }, { paddleCustomers: [{ id: 'ctm_7', email: 'maria@exemplo.com' }], owners: { ctm_7: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' } });
  const r = await doCheckout();
  assert.equal(r.status, 409);
  assert.deepEqual(await r.json(), { error: 'customer_belongs_to_another_account' });
  assert.ok(!paddleCalls.includes('POST /transactions'));
  assert.ok(logs.some((l) => l.startsWith('paddle_checkout_customer_conflict')));
});

test('checkout: criação de cliente com 409 (corrida) volta a procurar em vez de falhar', async () => {
  const { sent } = setup({ status: 201, body: { data: { id: 'txn_1' } } }, { paddleCustomers: [], createConflict: true });
  // 1.ª procura vazia, criação 409, 2.ª procura continua vazia → erro controlado (502), nunca checkout com outro cliente
  const r = await doCheckout();
  assert.equal(r.status, 502);
  assert.ok(!sent.some((x) => x.path === '/transactions'));
});

test('checkout: erro da Paddle chega ao browser como código real (não genérico) e fica registado sem segredos', async () => {
  const { logs } = setup({ status: 400, body: { error: { type: 'request_error', code: 'transaction_default_checkout_url_not_set', detail: 'A default payment link must be set for maria@exemplo.com' }, meta: { request_id: 'req_abc' } } });
  const r = await doCheckout();
  assert.equal(r.status, 502);
  const b = await r.json();
  assert.equal(b.error, 'checkout_failed');
  assert.deepEqual(b.reason, { kind: 'configuration', status: 400, code: 'transaction_default_checkout_url_not_set', requestId: 'req_abc' });
  const line = logs.find((l) => l.startsWith('paddle_checkout_failed'))!;
  assert.ok(line, 'sem log estruturado');
  const logged = JSON.parse(line.slice('paddle_checkout_failed '.length));
  assert.equal(logged.status, 400);
  assert.equal(logged.code, 'transaction_default_checkout_url_not_set');
  assert.equal(logged.env, 'sandbox');
  assert.equal(logged.priceId, 'pri_01m9rh4y49a7cpezjqbww8r0kc');
  for (const bad of [KEY, 'SEGREDO123456', 'maria@exemplo.com', UID, 'Bearer good', 'sb_secret_x']) {
    assert.ok(!line.includes(bad), `log com ${bad}`);
    assert.ok(!JSON.stringify(b).includes(bad), `resposta com ${bad}`);
  }
});

test('checkout: 403 (permissões), 401 (chave) e 404 (preço) ficam distinguidos', async () => {
  for (const [status, code, kind] of [[403, 'forbidden', 'permission'], [401, 'authentication_failed', 'authentication'], [404, 'not_found', 'not_found']] as const) {
    setup({ status, body: { error: { code, detail: 'x' } } });
    const b = await (await doCheckout()).json();
    assert.equal(b.reason.kind, kind);
    assert.equal(b.reason.status, status);
  }
});

test('checkout: falha de rede até à Paddle é identificada', async () => {
  const { logs } = setup('throw');
  const r = await doCheckout();
  assert.equal(r.status, 502);
  assert.equal((await r.json()).reason.kind, 'network');
  assert.ok(logs.some((l) => l.includes('network_error')));
});

test('checkout: chave de outro ambiente é recusada antes de chamar a Paddle e o motivo é claro', async () => {
  const { paddleCalls, logs } = setup({ status: 201, body: { data: { id: 'x' } } });
  const r = await doCheckout({ ...ENV, PADDLE_API_KEY: 'test_0123456789abcdef0123456789a' });
  assert.equal(r.status, 502);
  const b = await r.json();
  assert.equal(b.reason.code, 'api_key_env_mismatch');
  assert.equal(b.reason.kind, 'configuration');
  assert.deepEqual(paddleCalls, []);
  assert.ok(!logs.join('\n').includes('test_0123456789abcdef'));
});

test('portal: erro da Paddle também devolve reason e regista', async () => {
  const { logs } = setup({ status: 403, body: { error: { code: 'forbidden', detail: 'no' } } }, { customer: true });
  const r = await doPortal();
  assert.equal(r.status, 502);
  const b = await r.json();
  assert.equal(b.error, 'portal_failed');
  assert.equal(b.reason.kind, 'permission');
  assert.ok(logs.some((l) => l.startsWith('paddle_portal_failed')));
});
