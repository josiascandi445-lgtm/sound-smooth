import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost as webhook } from '../functions/api/webhooks/paddle';
import type { Env } from '../functions/_lib/env';
import { PRICE_MONTH, SECRET, USER, header, subEvent, txnEvent } from './helpers';

const ENV: Env = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'sb_publishable_x', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_x', PADDLE_ENV: 'sandbox', PADDLE_WEBHOOK_SECRET: SECRET };
const real = globalThis.fetch; const realErr = console.error;
afterEach(() => { globalThis.fetch = real; console.error = realErr; });

type Rpc = { status: number; body: unknown };
function setup(rpc: Rpc, mappedTo?: string) {
  const writes: { method: string; table: string; body: unknown }[] = []; const rpcBodies: unknown[] = []; const logs: string[] = [];
  console.error = (...a: unknown[]) => { logs.push(a.map(String).join(' ')); };
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input)); const m = init?.method ?? 'GET';
    const j = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });
    if (url.pathname === '/rest/v1/rpc/record_paddle_event') { rpcBodies.push(JSON.parse(String(init?.body))); return j(rpc.body, rpc.status); }
    const table = url.pathname.replace('/rest/v1/', '');
    if (m !== 'GET' && m !== 'HEAD') { writes.push({ method: m, table, body: init?.body ? JSON.parse(String(init.body)) : null }); return j([], m === 'POST' ? 201 : 200); }
    if (table === 'plan_prices') return j([{ plan_id: 'vip', interval: 'month' }]);
    if (table === 'paddle_customers' && mappedTo) return j([{ user_id: mappedTo }]);
    if (table === 'profiles') return j([{ id: USER }]);
    return j([]);
  }) as typeof fetch;
  return { writes, rpcBodies, logs };
}
const post = async (ev: unknown, badSig = false) => {
  const body = JSON.stringify(ev); const ts = Math.floor(Date.now() / 1000);
  return (await webhook({ request: new Request('https://a.test/api/webhooks/paddle', { method: 'POST', body, headers: { 'paddle-signature': header(body, badSig ? ts : ts, badSig ? 'outro_segredo' : SECRET) } }), env: ENV } as never)) as Response;
};
const NEW = { status: 200, body: { state: 'new', erased: false } };

test('migração por aplicar (PGRST202): 503, NADA gravado em paddle_events nem em nenhuma tabela, sem payload nos registos', async () => {
  const { writes, logs } = setup({ status: 404, body: { code: 'PGRST202', message: 'Could not find the function' } });
  const ev = subEvent('subscription.created', '2026-12-10T10:00:01Z', { price: PRICE_MONTH, userId: USER });
  (ev.data as Record<string, unknown>).email = 'pessoa@exemplo.com';
  const r = await post(ev);
  assert.equal(r.status, 503); assert.deepEqual(await r.json(), { received: false, error: 'storage_unavailable' });
  assert.deepEqual(writes, [], 'nenhum caminho alternativo grava o evento');
  const l = logs.join('\n'); assert.match(l, /paddle_webhook_storage_unavailable/); assert.match(l, /migration_missing/);
  assert.ok(!l.includes('pessoa@exemplo.com') && !l.includes(USER), 'o registo não inclui dados do evento');
});

test('erro da base de dados no registo: 503 e nada gravado', async () => {
  const { writes } = setup({ status: 500, body: { code: 'XX000', message: 'boom' } });
  const r = await post(subEvent('subscription.created', '2026-12-10T10:00:01Z', { price: PRICE_MONTH, userId: USER }));
  assert.equal(r.status, 503); assert.deepEqual(writes, []);
});

test('resposta inesperada da função: 503 (nunca se assume "new")', async () => {
  const { writes } = setup({ status: 200, body: { state: 'talvez' } });
  assert.equal((await post(subEvent('subscription.created', '2026-12-10T10:00:01Z', { price: PRICE_MONTH, userId: USER }))).status, 503);
  assert.deepEqual(writes, []);
});

test('evento normal: o corpo completo só vai à função SQL; depois só se atualiza processed/error (nunca o payload)', async () => {
  const { writes, rpcBodies } = setup(NEW);
  const r = await post(subEvent('subscription.created', '2026-12-10T10:00:01Z', { price: PRICE_MONTH, userId: USER }));
  assert.equal(r.status, 200);
  assert.equal(rpcBodies.length, 1);
  assert.deepEqual(Object.keys(rpcBodies[0] as object).sort(), ['p_env', 'p_event']);
  assert.ok(writes.some((w) => w.table === 'subscriptions'), 'a subscrição sincroniza');
  const ev = writes.filter((w) => w.table === 'paddle_events');
  assert.ok(ev.length > 0 && ev.every((w) => w.method === 'PATCH' && !('payload' in (w.body as object))), JSON.stringify(ev));
});

test('sujeito eliminado: 200 "ignored", sem criar subscrição nem ligação de cliente', async () => {
  const { writes } = setup({ status: 200, body: { state: 'new', erased: true } });
  const r = await post(subEvent('subscription.updated', '2026-12-10T10:00:01Z', { price: PRICE_MONTH, userId: USER }));
  assert.equal(r.status, 200); assert.deepEqual(await r.json(), { received: true, result: 'ignored' });
  assert.deepEqual(writes.map((w) => w.table).filter((t) => t !== 'paddle_events'), []);
});

test('sujeito eliminado: transação guarda-se sem utilizador', async () => {
  const { writes } = setup({ status: 200, body: { state: 'new', erased: true } });
  const r = await post(txnEvent('transaction.completed', '2026-12-10T10:00:02Z'));
  assert.equal(r.status, 200);
  const t = writes.find((w) => w.table === 'transactions');
  assert.ok(t); assert.equal((t!.body as { user_id: unknown }).user_id, null);
});

test('duplicado já concluído: 200 "duplicate" sem tocar em mais nada', async () => {
  const { writes } = setup({ status: 200, body: { state: 'done', erased: false } });
  const r = await post(subEvent('subscription.created', '2026-12-10T10:00:01Z', { price: PRICE_MONTH, userId: USER }));
  assert.equal(r.status, 200); assert.deepEqual(await r.json(), { received: true, result: 'duplicate' });
  assert.deepEqual(writes, []);
});

test('assinatura inválida: 401 e a função SQL nem é chamada', async () => {
  const s = setup(NEW);
  const r = await post(subEvent('subscription.created', '2026-12-10T10:00:01Z'), true);
  assert.equal(r.status, 401); assert.equal(s.rpcBodies.length, 0); assert.deepEqual(s.writes, []);
});

test('conflito de identidade: 200, nada gravado (sem subscrição, sem ligação), evento fica por concluir e o registo traz só identificadores', async () => {
  const OTHER = '22222222-2222-4222-8222-222222222222';
  const { writes, logs } = setup(NEW, OTHER); // o cliente ctm_1 pertence a OTHER; custom_data = USER
  const r = await post(subEvent('subscription.created', '2026-12-10T10:00:01Z', { price: PRICE_MONTH, userId: USER, customer: 'ctm_1' }));
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { received: true, result: 'conflict' });
  assert.deepEqual(writes.map((w) => w.table), ['paddle_events'], 'só o estado do evento é atualizado');
  const w = writes[0].body as { processed: boolean; error: string };
  assert.equal(w.processed, false); assert.equal(w.error, 'CONFLICT:customer_user_mismatch');
  const line = logs.find((l) => l.startsWith('paddle_identity_conflict'))!;
  const o = JSON.parse(line.slice('paddle_identity_conflict '.length));
  assert.deepEqual([o.code, o.customerId, o.customUserId, o.mappedUserId], ['customer_user_mismatch', 'ctm_1', USER, OTHER]);
});
