/// <reference types="@cloudflare/workers-types" />
// GET/PUT /api/account/preferences — preferências do utilizador (fonte, efeito, layout). Só chaves conhecidas.
import { sanitizePrefs } from '../../../shared/accounts';
import { LYRIC_FONTS } from '../../../src/lib/fonts';
import { authenticate } from '../../_lib/account';
import { json, type Env } from '../../_lib/env';
import { Supabase, eq } from '../../_lib/supabase';

const FONT_IDS = LYRIC_FONTS.map((f) => f.id);

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const db = new Supabase(env);
  const user = await authenticate(request, env, db);
  if (!user) return json({ error: 'auth_required' }, 401);
  const r = await db.select<{ prefs: unknown }>('user_preferences', `user_id=${eq(user.id)}&select=prefs`);
  return json({ prefs: sanitizePrefs(r[0]?.prefs, FONT_IDS) });
};

export const onRequestPut: PagesFunction<Env> = async ({ request, env }) => {
  const db = new Supabase(env);
  const user = await authenticate(request, env, db);
  if (!user) return json({ error: 'auth_required' }, 401);
  const body = await request.json().catch(() => null);
  const prefs = sanitizePrefs(body, FONT_IDS);
  await db.upsert('user_preferences', { user_id: user.id, prefs, updated_at: new Date().toISOString() }, 'user_id');
  return json({ prefs });
};
