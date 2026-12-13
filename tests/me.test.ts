import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet as me } from '../functions/api/me';
import type { Env } from '../functions/_lib/env';

const ENV: Env = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'sb_publishable_x', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_x' };
const UID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });

interface Mode { dbDown?: boolean; authStatus?: number; authBody?: unknown; authThrows?: boolean; unconfirmed?: boolean; profile?: { name: string | null; status: string } | null }
function fake(mode: Mode) {
  const log: string[] = [];
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s });
    if (url.pathname === '/auth/v1/user') {
      if (mode.authThrows) throw new TypeError('network');
      if (mode.authStatus) return json(mode.authBody ?? {}, mode.authStatus);
      const t = (init?.headers as Record<string, string>).authorization;
      return t === 'Bearer good' ? json({ id: UID, email: 'maria@exemplo.com', email_confirmed_at: mode.unconfirmed ? null : '2026-01-01T00:00:00Z', user_metadata: { name: 'Maria Silva' } }) : json({ error: 'x' }, 401);
    }
    if (mode.dbDown) return json({ message: 'relation does not exist' }, 404);
    const table = url.pathname.replace('/rest/v1/', '');
    if (method === 'POST') { log.push(`insert:${table}`); return new Response(null, { status: 201 }); }
    if (table === 'profiles') return json(mode.profile ? [mode.profile] : []);
    return json([]);
  }) as typeof fetch;
  return log;
}
const call = async (token?: string, env: Env = ENV) =>
  (await me({ request: new Request('https://a.test/api/me', { headers: token ? { authorization: `Bearer ${token}` } : {} }), env } as never)) as Response;

test('sem token → anónimo FREE (o player funciona sem conta)', async () => {
  fake({});
  const r = await call();
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.user, null);
  assert.equal(d.entitlements.plan, 'free');
});

test('token inválido → 401 session_expired (não finge ser anónimo)', async () => {
  fake({});
  const r = await call('bad');
  assert.equal(r.status, 401);
  assert.equal((await r.json()).error, 'session_expired');
});

test('token válido + perfil na BD → nome e email vêm da base de dados e da sessão', async () => {
  fake({ profile: { name: 'Maria da BD', status: 'active' } });
  const d = await (await call('good')).json();
  assert.deepEqual(d.user, { id: UID, email: 'maria@exemplo.com', name: 'Maria da BD' });
  assert.equal(d.degraded, null);
});

test('perfil em falta (conta anterior à migração) → auto-reparação e nome vindo do registo', async () => {
  const log = fake({ profile: null });
  const d = await (await call('good')).json();
  assert.equal(d.user.name, 'Maria Silva');
  assert.equal(d.user.email, 'maria@exemplo.com');
  assert.ok(log.includes('insert:profiles'));
  assert.equal(d.degraded, null);
});

test('BD indisponível (migrações por correr) → o utilizador continua identificado, FREE e marcado como degradado', async () => {
  fake({ dbDown: true });
  const r = await call('good');
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.user.email, 'maria@exemplo.com');
  assert.equal(d.user.name, 'Maria Silva');
  assert.equal(d.degraded, 'db_error');
  assert.equal(d.entitlements.plan, 'free');
});

test('Supabase não configurado → anónimo', async () => {
  fake({});
  const d = await (await call('good', {})).json();
  assert.equal(d.user, null);
});

test('Supabase Auth com erro 5xx → 503 auth_unavailable (NÃO é sessão expirada)', async () => {
  fake({ authStatus: 502 });
  const r = await call('good');
  assert.equal(r.status, 503);
  assert.equal((await r.json()).error, 'auth_unavailable');
});

test('Supabase Auth inacessível (rede) → 503, nunca 401', async () => {
  fake({ authThrows: true });
  assert.equal((await call('good')).status, 503);
});

test('429 do Auth → 503 (limite de pedidos não termina a sessão)', async () => {
  fake({ authStatus: 429 });
  assert.equal((await call('good')).status, 503);
});

test('chave de API do servidor recusada pelo gateway → 503 server_api_key_rejected (configuração, não sessão)', async () => {
  fake({ authStatus: 401, authBody: { message: 'Invalid API key' } });
  const r = await call('good');
  assert.equal(r.status, 503);
  assert.equal((await r.json()).reason, 'server_api_key_rejected');
});

test('token recusado pelo Supabase → 401 com motivo', async () => {
  fake({ authStatus: 401, authBody: { error_code: 'bad_jwt', msg: 'invalid JWT' } });
  const r = await call('good');
  assert.equal(r.status, 401);
  const d = await r.json();
  assert.equal(d.error, 'session_expired');
  assert.equal(d.reason, 'bad_jwt');
});

test('email por confirmar → 403 email_not_confirmed (não "sessão expirada")', async () => {
  fake({ unconfirmed: true });
  const r = await call('good');
  assert.equal(r.status, 403);
  assert.equal((await r.json()).error, 'email_not_confirmed');
});
