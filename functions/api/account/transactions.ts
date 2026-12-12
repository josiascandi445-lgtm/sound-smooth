/// <reference types="@cloudflare/workers-types" />
// GET /api/account/transactions — histórico de pagamentos do próprio utilizador (ambiente atual).
import { authenticate } from '../../_lib/account';
import { json, paddleEnvName, type Env } from '../../_lib/env';
import { Supabase, eq } from '../../_lib/supabase';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const db = new Supabase(env);
  const user = await authenticate(request, env, db);
  if (!user) return json({ error: 'auth_required' }, 401);
  const rows = await db.select('transactions', `user_id=${eq(user.id)}&environment=${eq(paddleEnvName(env))}&select=paddle_transaction_id,status,origin,amount,currency_code,occurred_at&order=occurred_at.desc&limit=50`);
  return json({ transactions: rows });
};
