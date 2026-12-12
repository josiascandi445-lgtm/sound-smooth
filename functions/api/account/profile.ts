/// <reference types="@cloudflare/workers-types" />
// PATCH /api/account/profile {name} — o utilizador atualiza o próprio nome (completar perfil).
import { validateName } from '../../../shared/accounts';
import { authenticate } from '../../_lib/account';
import { json, type Env } from '../../_lib/env';
import { Supabase } from '../../_lib/supabase';

export const onRequestPatch: PagesFunction<Env> = async ({ request, env }) => {
  const db = new Supabase(env);
  const user = await authenticate(request, env, db);
  if (!user) return json({ error: 'auth_required' }, 401);
  const body = (await request.json().catch(() => null)) as { name?: unknown } | null;
  const n = validateName(body?.name);
  if (!n.ok) return json({ error: 'bad_name', message: n.error }, 400);
  // upsert: cria o perfil se faltar (contas anteriores à migração)
  await db.upsert('profiles', { id: user.id, email: user.email, name: n.value, updated_at: new Date().toISOString() }, 'id');
  return json({ name: n.value });
};
