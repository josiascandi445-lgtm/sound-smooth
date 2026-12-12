import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { requireAdmin } from '../functions/_lib/admin';
import { onRequestPost as adminUserPost } from '../functions/api/admin/user';
import { onRequestGet as statsGet } from '../functions/api/admin/stats';
import type { Env } from '../functions/_lib/env';

const ENV: Env = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service' };
const ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const OTHER_ADMIN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

interface Db {
  tokens: Record<string, { id: string; email: string; confirmed: boolean }>;
  profiles: Record<string, { status: string }>;
  roles: Record<string, string>;
  log: string[];
}
let db: Db;
const realFetch = globalThis.fetch;

function eqVal(url: URL, col: string) { const v = url.searchParams.get(col); return v?.startsWith('eq.') ? decodeURIComponent(v.slice(3)) : null; }

beforeEach(() => {
  db = {
    tokens: {
      'tok-admin': { id: ADMIN, email: 'dono@exemplo.com', confirmed: true },
      'tok-user': { id: USER, email: 'u@exemplo.com', confirmed: true },
      'tok-unconf': { id: USER, email: 'u@exemplo.com', confirmed: false },
      'tok-other': { id: OTHER_ADMIN, email: 'o@exemplo.com', confirmed: true },
    },
    profiles: { [ADMIN]: { status: 'active' }, [USER]: { status: 'active' }, [OTHER_ADMIN]: { status: 'active' } },
    roles: { [ADMIN]: 'admin' },
    log: [],
  };
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    const json = (d: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(d), { status, headers });
    if (url.pathname === '/auth/v1/user') {
      const t = (init?.headers as Record<string, string>).authorization.replace('Bearer ', '');
      const u = db.tokens[t];
      return u ? json({ id: u.id, email: u.email, email_confirmed_at: u.confirmed ? '2026-01-01T00:00:00Z' : null }) : json({ error: 'bad' }, 401);
    }
    if (url.pathname.startsWith('/auth/v1/admin/users/')) { db.log.push(`ban:${url.pathname.split('/').pop()}:${JSON.parse(String(init?.body)).ban_duration}`); return json({}); }
    const table = url.pathname.replace('/rest/v1/', '');
    if (method === 'HEAD') return new Response(null, { status: 200, headers: { 'content-range': `*/${Object.keys(db.roles).length}` } });
    if (method === 'GET') {
      if (table === 'profiles') { const id = eqVal(url, 'id'); return json(id && db.profiles[id] ? [{ id, ...db.profiles[id] }] : []); }
      if (table === 'admin_roles') { const id = eqVal(url, 'user_id'); return json(id && db.roles[id] ? [{ role: db.roles[id] }] : []); }
      return json([]);
    }
    if (method === 'POST') {
      const body = JSON.parse(String(init?.body));
      if (table === 'admin_roles') db.roles[body.user_id] = body.role;
      db.log.push(`insert:${table}:${body.action ?? ''}`);
      return new Response(null, { status: 201 });
    }
    if (method === 'PATCH') { const id = eqVal(url, 'id'); if (table === 'profiles' && id) db.profiles[id].status = JSON.parse(String(init?.body)).status; db.log.push(`update:${table}`); return new Response(null, { status: 204 }); }
    return json({}, 404);
  }) as typeof fetch;
});
afterEach(() => { globalThis.fetch = realFetch; });

const req = (token?: string, body?: unknown, method = 'GET') =>
  new Request('https://app.test/api/admin/x', { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
const status = (r: unknown) => (r instanceof Response ? r.status : 200);

test('sem token, token inválido ou email por confirmar → 401', async () => {
  assert.equal(status(await requireAdmin(req(), ENV)), 401);
  assert.equal(status(await requireAdmin(req('nope'), ENV)), 401);
  assert.equal(status(await requireAdmin(req('tok-unconf'), ENV)), 401);
});

test('utilizador comum → 403; admin → acesso', async () => {
  assert.equal(status(await requireAdmin(req('tok-user'), ENV)), 403);
  const ok = await requireAdmin(req('tok-admin'), ENV);
  assert.ok(!(ok instanceof Response));
});

test('papel support não acede ao painel', async () => {
  db.roles[USER] = 'support';
  assert.equal(status(await requireAdmin(req('tok-user'), ENV)), 403);
});

test('admin suspenso perde o acesso', async () => {
  db.profiles[ADMIN].status = 'suspended';
  assert.equal(status(await requireAdmin(req('tok-admin'), ENV)), 403);
});

test('sem Supabase configurado ninguém é admin', async () => {
  assert.equal(status(await requireAdmin(req('tok-admin'), {})), 401);
});

test('bootstrap: só o email configurado, confirmado, e só quando não há admins', async () => {
  db.roles = {};
  const env = { ...ENV, ADMIN_BOOTSTRAP_EMAIL: 'dono@exemplo.com' };
  assert.equal(status(await requireAdmin(req('tok-user'), env)), 403); // outro email
  assert.equal(db.roles[USER], undefined);
  const r = await requireAdmin(req('tok-admin'), env);
  assert.ok(!(r instanceof Response));
  assert.equal(db.roles[ADMIN], 'admin');
  assert.ok(db.log.includes('insert:audit_log:admin.bootstrap'));
  // já existe admin → ninguém mais se torna admin por esta via
  assert.equal(status(await requireAdmin(req('tok-other'), { ...env, ADMIN_BOOTSTRAP_EMAIL: 'o@exemplo.com' })), 403);
});

test('o frontend não consegue tornar-se admin: o papel vem só da base de dados', async () => {
  const r = new Request('https://app.test/api/admin/stats', { headers: { authorization: 'Bearer tok-user', 'x-role': 'admin' } });
  assert.equal((await statsGet({ request: r, env: ENV } as never) as Response).status, 403);
});

test('ações: motivo obrigatório, não se suspende a si próprio, não mexe noutro admin', async () => {
  const post = async (b: unknown) => (await adminUserPost({ request: req('tok-admin', b, 'POST'), env: ENV } as never)) as Response;
  assert.equal((await post({ id: USER, action: 'suspend', reason: '' })).status, 400);
  assert.equal((await post({ id: USER, action: 'nada', reason: 'xxxx' })).status, 400);
  assert.equal((await post({ id: 'não-uuid', action: 'suspend', reason: 'xxxx' })).status, 400);
  assert.equal((await post({ id: ADMIN, action: 'suspend', reason: 'teste' })).status, 403);
  db.roles[OTHER_ADMIN] = 'admin';
  assert.equal((await post({ id: OTHER_ADMIN, action: 'suspend', reason: 'teste' })).status, 403);
  assert.equal(db.profiles[OTHER_ADMIN].status, 'active');
});

test('suspensão: regista auditoria ANTES de agir, atualiza o perfil e bloqueia o login; utilizador comum é recusado', async () => {
  const denied = (await adminUserPost({ request: req('tok-user', { id: ADMIN, action: 'suspend', reason: 'teste' }, 'POST'), env: ENV } as never)) as Response;
  assert.equal(denied.status, 403);
  assert.equal(db.profiles[ADMIN].status, 'active');

  const r = (await adminUserPost({ request: req('tok-admin', { id: USER, action: 'suspend', reason: 'abuso confirmado' }, 'POST'), env: ENV } as never)) as Response;
  assert.equal(r.status, 200);
  assert.equal(db.profiles[USER].status, 'suspended');
  const iAudit = db.log.indexOf('insert:audit_log:admin.suspend');
  const iUpdate = db.log.indexOf('update:profiles');
  assert.ok(iAudit >= 0 && iUpdate > iAudit, 'auditoria antes da alteração');
  assert.ok(db.log.includes(`ban:${USER}:876000h`));
});

test('chaves novas do Supabase (sb_…) vão só em apikey; chaves antigas (JWT) mantêm Authorization', async () => {
  const { Supabase } = await import('../functions/_lib/supabase');
  const seen: Record<string, string>[] = [];
  const spy = (async (_u: string, init: RequestInit) => { seen.push(init.headers as Record<string, string>); return new Response('[]', { status: 200 }); }) as unknown as typeof fetch;
  await new Supabase({ ...ENV, SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_abc' }, spy).select('profiles', 'select=id');
  assert.equal(seen[0].apikey, 'sb_secret_abc');
  assert.equal(seen[0].authorization, undefined);
  await new Supabase({ ...ENV, SUPABASE_SERVICE_ROLE_KEY: 'eyJ.legacy.jwt' }, spy).select('profiles', 'select=id');
  assert.equal(seen[1].authorization, 'Bearer eyJ.legacy.jwt');
});
