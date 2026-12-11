/// <reference types="@cloudflare/workers-types" />
// GET /api/billing/config — dados PÚBLICOS para inicializar o Paddle.js e mostrar preços configurados.
import { json, paddleEnvName, supabaseConfigured, type Env } from '../../_lib/env';
import { Supabase, eq } from '../../_lib/supabase';

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  const environment = paddleEnvName(env);
  if (!env.PADDLE_CLIENT_TOKEN || !supabaseConfigured(env)) return json({ enabled: false });
  const prices = await new Supabase(env)
    .select<{ interval: 'month' | 'year'; amount: string | null; currency_code: string | null }>(
      'plan_prices', `environment=${eq(environment)}&active=eq.true&select=interval,amount,currency_code`)
    .catch(() => []);
  // devolve só o necessário; o paddle_price_id nunca sai do servidor (o servidor escolhe o preço)
  return json({ enabled: prices.length > 0, environment, clientToken: env.PADDLE_CLIENT_TOKEN, prices });
};
