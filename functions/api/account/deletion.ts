/// <reference types="@cloudflare/workers-types" />
// GET /api/account/deletion — diz se a conta pode ser eliminada agora e, se não, porquê. Só lê; não altera nada.
import { authenticate } from '../../_lib/account';
import { assessDeletion } from '../../_lib/deletion';
import { json, type Env } from '../../_lib/env';
import { Supabase } from '../../_lib/supabase';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const db = new Supabase(env);
  const user = await authenticate(request, env, db);
  if (!user) return json({ error: 'auth_required' }, 401);
  const a = await assessDeletion(env, db, user.id);
  // só estado e datas: nada de identificadores da Paddle para o browser
  return json({ canDelete: a.canDelete, blockers: a.blockers, subscriptions: a.subscriptions.map((s) => ({ status: s.status, scheduledCancel: s.scheduledCancel, periodEnd: s.periodEnd })) });
};
