import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost as del } from '../functions/api/account/delete';
import { onRequestGet as status } from '../functions/api/account/deletion';
import type { Env } from '../functions/_lib/env';

const UID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const KEY = 'pdl_sdbx_apikey_SEGREDO123456';
const ENV: Env = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'sb_publishable_x', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_x', PADDLE_ENV: 'sandbox', PADDLE_API_KEY: KEY };
const real = globalThis.fetch;
const realErr = console.error;
afterEach(() => { globalThis.fetch = real; console.error = realErr; });

interface World {
  customers?: string[]; localSubs?: { id: string; status: string; env?: string }[];
  paddle?: Record<string, { status: string; cancel?: boolean; end?: string }>; paddleDown?: boolean; noKey?: boolean;
  password?: 'ok' | 'wrong' | 'rate' | 'down'; suspended?: boolean; admin?: boolean; adminCount?: number;
  rpc?: 'ok' | 'missing' | 'active_subscription' | 'boom'; authDelete?: number;
}
function setup(w: World = {}) {
  const calls: string[] = []; const logs: string[] = []; const bodies: Record<string, unknown> = {};
  console.error = (...a: unknown[]) => { logs.push(a.map(String).join(' ')); };
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input)); const m = init?.method ?? 'GET';
    const j = (d: unknown, s = 200, h: Record<string, string> = {}) => new Response(JSON.stringify(d), { status: s, headers: h });
    const tag = `${m} ${url.pathname}`;
    if (url.hostname === 'sandbox-api.paddle.com') {
      calls.push(`paddle ${tag}`);
      if (w.paddleDown) return j({ error: { code: 'internal', detail: 'x' } }, 503);
      if (url.pathname === '/subscriptions') return j({ data: (w.customers ?? []).length ? Object.entries(w.paddle ?? {}).map(([id, s]) => ({ id, status: s.status, customer_id: 'ctm_1', scheduled_change: s.cancel ? { action: 'cancel', effective_at: s.end } : null, current_billing_period: { ends_at: s.end } })) : [] });
      const id = url.pathname.split('/')[2]; const s = w.paddle?.[id];
      return s ? j({ data: { id, status: s.status, customer_id: 'ctm_1', scheduled_change: s.cancel ? { action: 'cancel', effective_at: s.end } : null, current_billing_period: { ends_at: s.end } } }) : j({ error: { code: 'entity_not_found' } }, 404);
    }
    if (url.pathname === '/auth/v1/user') return j({ id: UID, email: 'maria@exemplo.com', email_confirmed_at: '2026-01-01T00:00:00Z', user_metadata: { name: 'Maria' } });
    if (url.pathname === '/auth/v1/token') {
      calls.push(tag); bodies.token = JSON.parse(String(init?.body));
      if (w.password === 'wrong') return j({ error_code: 'invalid_credentials' }, 400);
      if (w.password === 'rate') return j({ error_code: 'over_request_rate_limit' }, 429);
      if (w.password === 'down') throw new TypeError('fetch failed');
      return j({ access_token: 'tmp_session' });
    }
    if (url.pathname === '/auth/v1/logout') { calls.push(tag); return j({}); }
    if (m === 'DELETE' && url.pathname.startsWith('/auth/v1/admin/users/')) { calls.push(tag); return j({}, w.authDelete ?? 200); }
    if (url.pathname === '/rest/v1/rpc/prepare_user_erasure') {
      calls.push(tag); bodies.rpc = JSON.parse(String(init?.body));
      if (w.rpc === 'missing') return j({ code: 'PGRST202', message: 'Could not find the function' }, 404);
      if (w.rpc === 'active_subscription') return j({ code: 'P0001', message: 'active_subscription' }, 400);
      if (w.rpc === 'boom') return j({ code: 'XX000', message: 'segredo interno' }, 500);
      return j({ events_redacted: 1 });
    }
    const table = url.pathname.replace('/rest/v1/', '');
    if (table === 'audit_log' && m === 'POST') { calls.push('audit'); bodies.audit = JSON.parse(String(init?.body)); return new Response(null, { status: 201 }); }
    if (table === 'profiles') return j([{ status: w.suspended ? 'suspended' : 'active', name: 'Maria' }]);
    if (table === 'paddle_customers') return j((w.customers ?? []).map((c) => ({ paddle_customer_id: c, environment: 'sandbox' })));
    if (table === 'subscriptions') return j((w.localSubs ?? []).map((s) => ({ paddle_subscription_id: s.id, status: s.status, environment: s.env ?? 'sandbox' })));
    if (table === 'admin_roles') {
      if (m === 'HEAD') return new Response(null, { status: 200, headers: { 'content-range': `0-0/${w.adminCount ?? 2}` } });
      return j(w.admin ? [{ role: 'admin' }] : []);
    }
    return j([]);
  }) as typeof fetch;
  const env = w.noKey ? { ...ENV, PADDLE_API_KEY: undefined } : ENV;
  return { calls, logs, bodies, env };
}
const req = (path: string, body?: unknown, method = 'POST') => new Request(`https://a.test${path}`, { method, headers: { authorization: 'Bearer good', 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
const GOOD = { password: 'Palavra#Passe1', confirm: 'ELIMINAR' };
const run = async (w: World, body: unknown = GOOD) => { const s = setup(w); const r = (await del({ request: req('/api/account/delete', body), env: s.env } as never)) as Response; return { r, ...s, b: (await r.json()) as Record<string, unknown> }; };
const destructive = (calls: string[]) => calls.filter((c) => c.includes('rpc/erase') || c.startsWith('DELETE /auth') || c === 'audit');

test('conta FREE sem dados de cobrança: reautentica, limpa, apaga o utilizador e regista só o hash', async () => {
  const { r, calls, bodies, logs } = await run({});
  assert.equal(r.status, 200);
  const i = (x: string) => calls.findIndex((c) => c.includes(x));
  assert.ok(i('/auth/v1/token') < i('rpc/prepare_user_erasure') && i('rpc/prepare_user_erasure') < i('DELETE /auth/v1/admin/users'), `ordem: ${calls.join(' | ')}`);
  assert.ok(!calls.includes('audit'), 'o registo da eliminação é do trigger (atómico), não de um pedido separado');
  assert.equal(calls.filter((c) => c.startsWith('paddle')).length, 0, 'sem dados Paddle não há chamadas à Paddle');
  assert.deepEqual(bodies.rpc, { p_user: UID, p_customer_ids: [] });
  const all = JSON.stringify([bodies.rpc, logs]);
  for (const s of ['maria@exemplo.com', 'Maria', 'Palavra#Passe1', 'tmp_session']) assert.ok(!all.includes(s), `registo expõe "${s}"`);
  assert.ok(!JSON.stringify(logs).includes(UID), 'os registos não incluem o id');
  assert.deepEqual(bodies.token, { email: 'maria@exemplo.com', password: 'Palavra#Passe1' });
  assert.ok(calls.includes('POST /auth/v1/logout'), 'a sessão da verificação é terminada');
});

test('subscrição cancelada na Paddle: elimina', async () => {
  const { r, calls, bodies } = await run({ customers: ['ctm_1'], localSubs: [{ id: 'sub_1', status: 'canceled' }], paddle: { sub_1: { status: 'canceled' } } });
  assert.equal(r.status, 200);
  assert.ok(calls.some((c) => c === 'paddle GET /subscriptions'));
  // os ids de clientes descobertos (BD + Paddle) vão para a intenção de eliminação
  assert.deepEqual(bodies.rpc, { p_user: UID, p_customer_ids: ['ctm_1'] });
});

test('subscrição ativa na Paddle: 409, e NADA destrutivo nem reautenticação', async () => {
  const { r, b, calls } = await run({ customers: ['ctm_1'], localSubs: [{ id: 'sub_1', status: 'active' }], paddle: { sub_1: { status: 'active', end: '2027-01-10T00:00:00Z' } } });
  assert.equal(r.status, 409);
  assert.deepEqual((b.blockers as { code: string }[]).map((x) => x.code), ['subscription_open']);
  assert.deepEqual(destructive(calls), []);
  assert.ok(!calls.includes('POST /auth/v1/token'));
});

test('a Paddle manda: a nossa BD diz "canceled" mas a Paddle diz "active" → bloqueia', async () => {
  const { r } = await run({ customers: ['ctm_1'], localSubs: [{ id: 'sub_1', status: 'canceled' }], paddle: { sub_1: { status: 'active' } } });
  assert.equal(r.status, 409);
});

test('subscrição que nunca chegou à nossa BD mas existe na Paddle (webhook perdido) também bloqueia', async () => {
  const { r, b } = await run({ customers: ['ctm_1'], localSubs: [], paddle: { sub_9: { status: 'past_due' } } });
  assert.equal(r.status, 409);
  assert.deepEqual((b.blockers as { code: string }[]).map((x) => x.code), ['subscription_open']);
});

test('cancelamento agendado: 409 com a data do fim do período pago; não é tratado como terminado', async () => {
  const { r, b, calls } = await run({ customers: ['ctm_1'], localSubs: [{ id: 'sub_1', status: 'active' }], paddle: { sub_1: { status: 'active', cancel: true, end: '2027-01-10T10:00:00Z' } } });
  assert.equal(r.status, 409);
  assert.deepEqual(b.blockers, [{ code: 'subscription_cancel_scheduled', until: '2027-01-10T10:00:00Z' }]);
  assert.deepEqual(destructive(calls), []);
});

test('Paddle inacessível / chave em falta / registo noutro ambiente por cancelar: bloqueia (billing_unverifiable)', async () => {
  for (const w of [{ customers: ['ctm_1'], localSubs: [{ id: 'sub_1', status: 'canceled' }], paddleDown: true }, { customers: ['ctm_1'], noKey: true }, { localSubs: [{ id: 'sub_L', status: 'active', env: 'live' }] }] as World[]) {
    const { r, b, calls } = await run(w);
    assert.equal(r.status, 409, JSON.stringify(w));
    assert.deepEqual((b.blockers as { code: string }[]).map((x) => x.code), ['billing_unverifiable'], JSON.stringify(w));
    assert.deepEqual(destructive(calls), []);
  }
});

test('erro da Paddle fica registado sem segredos e sem e-mail', async () => {
  const { logs } = await run({ customers: ['ctm_1'], paddleDown: true });
  const l = logs.find((x) => x.startsWith('paddle_deletion_check_failed'));
  assert.ok(l); assert.ok(!l!.includes(KEY));
});

test('palavra-passe errada: 403 e nada apagado; indisponível/limite: 503 (não confundir com errada)', async () => {
  const a = await run({ password: 'wrong' });
  assert.equal(a.r.status, 403); assert.equal(a.b.error, 'reauth_failed'); assert.deepEqual(destructive(a.calls), []);
  for (const p of ['rate', 'down'] as const) { const x = await run({ password: p }); assert.equal(x.r.status, 503, p); assert.equal(x.b.error, 'reauth_unavailable'); assert.deepEqual(destructive(x.calls), []); }
});

test('confirmação e palavra-passe obrigatórias (validado antes de qualquer chamada externa)', async () => {
  for (const body of [{ password: 'x', confirm: 'nao' }, { confirm: 'ELIMINAR' }, {}]) {
    const { r, calls } = await run({}, body);
    assert.equal(r.status, 400);
    assert.deepEqual(calls.filter((c) => !c.includes('/auth/v1/user')), []);
  }
});

test('sem sessão válida: 401', async () => {
  const s = setup({});
  const r = (await del({ request: new Request('https://a.test/api/account/delete', { method: 'POST', body: JSON.stringify(GOOD) }), env: s.env } as never)) as Response;
  assert.equal(r.status, 401); assert.deepEqual(destructive(s.calls), []);
});

test('conta suspensa e último administrador não podem eliminar; admin com outro admin pode', async () => {
  assert.deepEqual((await run({ suspended: true })).b.blockers, [{ code: 'account_suspended' }]);
  const last = await run({ admin: true, adminCount: 1 });
  assert.equal(last.r.status, 409); assert.deepEqual(last.b.blockers, [{ code: 'last_admin' }]); assert.deepEqual(destructive(last.calls), []);
  assert.equal((await run({ admin: true, adminCount: 2 })).r.status, 200);
});

test('migração em falta: 503 claro e o utilizador NÃO é apagado', async () => {
  const { r, b, calls } = await run({ rpc: 'missing' });
  assert.equal(r.status, 503); assert.equal(b.error, 'migration_missing');
  assert.ok(!calls.some((c) => c.startsWith('DELETE /auth')));
});

test('a última barreira da BD (corrida com um webhook) devolve 409 e não apaga o utilizador', async () => {
  const { r, b, calls } = await run({ rpc: 'active_subscription' });
  assert.equal(r.status, 409); assert.deepEqual(b.blockers, [{ code: 'subscription_open' }]);
  assert.ok(!calls.some((c) => c.startsWith('DELETE /auth')));
});

test('falha na preparação: 500 sem detalhes internos, utilizador intacto, repetível', async () => {
  const { r, b, calls } = await run({ rpc: 'boom' });
  assert.equal(r.status, 500); assert.deepEqual(b, { error: 'deletion_failed', step: 'prepare' });
  assert.ok(!JSON.stringify(b).includes('segredo'));
  assert.ok(!calls.some((c) => c.startsWith('DELETE /auth')));
});

test('falha ao apagar no Auth: 500; a limpeza é um trigger na mesma transação, por isso nada mais foi chamado nem alterado', async () => {
  const { r, b, calls } = await run({ authDelete: 500 });
  assert.equal(r.status, 500); assert.deepEqual(b, { error: 'deletion_failed', step: 'account' });
  assert.deepEqual(calls.filter((c) => c !== 'POST /auth/v1/token' && c !== 'POST /auth/v1/logout'), ['POST /rest/v1/rpc/prepare_user_erasure', 'DELETE /auth/v1/admin/users/' + UID]);
});

test('GET /api/account/deletion: só estado e datas, sem ids da Paddle, e não altera nada', async () => {
  const s = setup({ customers: ['ctm_1'], localSubs: [{ id: 'sub_1', status: 'active' }], paddle: { sub_1: { status: 'active', cancel: true, end: '2027-01-10T10:00:00Z' } } });
  const r = (await status({ request: req('/api/account/deletion', undefined, 'GET'), env: s.env } as never)) as Response;
  assert.equal(r.status, 200);
  const b = await r.json();
  assert.equal(b.canDelete, false);
  assert.deepEqual(b.subscriptions, [{ status: 'active', scheduledCancel: true, periodEnd: '2027-01-10T10:00:00Z' }]);
  const t = JSON.stringify(b); assert.ok(!t.includes('sub_1') && !t.includes('ctm_1'));
  assert.deepEqual(destructive(s.calls), []);
});
