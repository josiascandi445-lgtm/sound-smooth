/// <reference types="@cloudflare/workers-types" />
// GET/PUT /api/account/preferences — preferências do utilizador (fonte, efeito, layout, tipografia, presets).
// Só chaves conhecidas; o que depende do VIP é validado aqui, no backend, com o plano real da conta.
import { prefsForRead, prefsForWrite, sanitizePrefs } from '../../../shared/accounts';
import { LYRIC_FONTS } from '../../../src/lib/fonts';
import { loadAccount } from '../../_lib/account';
import { json, type Env } from '../../_lib/env';
import { Supabase, eq } from '../../_lib/supabase';

const FONT_IDS = LYRIC_FONTS.map((f) => f.id);

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const acc = await loadAccount(request, env);
  if (!acc) return json({ error: 'auth_required' }, 401);
  const db = new Supabase(env);
  const r = await db.select<{ prefs: unknown }>('user_preferences', `user_id=${eq(acc.user.id)}&select=prefs`);
  return json({ prefs: prefsForRead(sanitizePrefs(r[0]?.prefs, FONT_IDS), acc.entitlements.features) });
};

export const onRequestPut: PagesFunction<Env> = async ({ request, env }) => {
  const acc = await loadAccount(request, env);
  if (!acc) return json({ error: 'auth_required' }, 401);
  const db = new Supabase(env);
  const body = await request.json().catch(() => null);
  const incoming = sanitizePrefs(body, FONT_IDS);
  const r = await db.select<{ prefs: unknown }>('user_preferences', `user_id=${eq(acc.user.id)}&select=prefs`);
  const prefs = prefsForWrite(sanitizePrefs(r[0]?.prefs, FONT_IDS), incoming, acc.entitlements.features);
  await db.upsert('user_preferences', { user_id: acc.user.id, prefs, updated_at: new Date().toISOString() }, 'user_id');
  return json({ prefs: prefsForRead(prefs, acc.entitlements.features) });
};
