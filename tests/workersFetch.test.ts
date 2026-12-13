// Regressão: no Cloudflare Workers, chamar `fetch` como método de outro objeto lança "Illegal invocation".
// Este fetch simulado reproduz essa regra: só funciona se `this` for undefined/globalThis.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Supabase } from '../functions/_lib/supabase';
import type { Env } from '../functions/_lib/env';

const env = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'sb_publishable_x', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_x' } as Env;

function strictFetch(this: unknown, input: RequestInfo | URL): Promise<Response> {
  if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation: function called with incorrect `this` reference');
  const url = String(input);
  if (url.endsWith('/auth/v1/user')) return Promise.resolve(new Response(JSON.stringify({ id: 'u1', email: 'a@b.pt', email_confirmed_at: '2026-01-01' }), { status: 200 }));
  return Promise.resolve(new Response('[]', { status: 200 }));
}

test('fetch injetado é chamado sem `this` (verifyToken)', async () => {
  const v = await new Supabase(env, strictFetch as unknown as typeof fetch).verifyToken('tok');
  assert.equal(v.status, 'ok');
});

test('fetch por omissão (global) é chamado sem `this` (verifyToken e select)', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = strictFetch as unknown as typeof fetch;
  try {
    const db = new Supabase(env);
    assert.equal((await db.verifyToken('tok')).status, 'ok');
    assert.deepEqual(await db.select('profiles', 'select=*'), []);
  } finally { globalThis.fetch = real; }
});

test('falha de rede devolve auth_unreachable com o tipo do erro (sem segredos)', async () => {
  const boom = (() => { throw new TypeError('network'); }) as unknown as typeof fetch;
  const v = await new Supabase(env, boom).verifyToken('tok');
  assert.equal(v.status, 'unavailable');
  assert.equal((v as { reason: string }).reason, 'auth_unreachable:TypeError');
});
