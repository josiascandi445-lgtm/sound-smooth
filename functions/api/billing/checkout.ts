/// <reference types="@cloudflare/workers-types" />
// POST /api/billing/checkout {interval:'month'|'year'} — cria a transação no servidor e devolve o id para o Paddle.js.
// O cliente nunca escolhe preço nem utilizador; abrir o checkout não concede nada (isso só acontece via webhook).
import { createCheckoutTransaction, describePaddleFailure, resolveCheckoutCustomer } from '../../../shared/paddleApi';
import { loadAccount } from '../../_lib/account';
import { json, paddleEnvName, type Env } from '../../_lib/env';
import { Supabase, eq } from '../../_lib/supabase';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.PADDLE_API_KEY) return json({ error: 'not_configured' }, 503);
  const account = await loadAccount(request, env);
  if (!account) return json({ error: 'auth_required' }, 401);
  if (account.status !== 'active') return json({ error: 'account_suspended' }, 403);
  if (account.entitlements.plan === 'vip') return json({ error: 'already_vip' }, 409);

  const body = (await request.json().catch(() => ({}))) as { interval?: string };
  if (body.interval !== 'month' && body.interval !== 'year') return json({ error: 'bad_interval' }, 400);
  // VIP Anual: rascunho. Só vende quando existir um preço anual ATIVO em plan_prices (ativação por configuração, sem código).

  const db = new Supabase(env);
  const penv = paddleEnvName(env);
  const price = (await db.select<{ paddle_price_id: string }>('plan_prices', `environment=${eq(penv)}&interval=${eq(body.interval)}&plan_id=eq.vip&active=eq.true&select=paddle_price_id&limit=1`))[0];
  if (!price) return json({ error: 'price_not_configured' }, 503);
  const cust = (await db.select<{ paddle_customer_id: string }>('paddle_customers', `user_id=${eq(account.user.id)}&environment=${eq(penv)}&select=paddle_customer_id&limit=1`))[0];

  // O e-mail do checkout é sempre o da conta autenticada (a sessão já exige e-mail confirmado), nunca um valor do browser.
  if (!cust && !account.user.email) return json({ error: 'account_email_missing' }, 409);

  try {
    const cfg = { env: penv, apiKey: env.PADDLE_API_KEY };
    let customerId = cust?.paddle_customer_id;
    if (!customerId) {
      const rc = await resolveCheckoutCustomer(cfg, {
        email: account.user.email!, userId: account.user.id,
        ownerOf: async (id) => (await db.select<{ user_id: string }>('paddle_customers', `paddle_customer_id=${eq(id)}&environment=${eq(penv)}&select=user_id&limit=1`))[0]?.user_id ?? null,
      });
      if ('conflict' in rc) {
        // o e-mail desta conta já pertence a um cliente Paddle ligado a outra conta: não se cria checkout
        console.error('paddle_checkout_customer_conflict', JSON.stringify({ env: penv, code: rc.conflict }));
        return json({ error: rc.conflict }, 409);
      }
      customerId = rc.customerId;
    }
    const t = await createCheckoutTransaction(cfg, { priceId: price.paddle_price_id, userId: account.user.id, customerId });
    return json({ transactionId: t.id });
  } catch (e) {
    // Registo estruturado e seguro: estado/código/pedido da Paddle, sem chave, tokens, cookies, e-mail nem user_id.
    const f = describePaddleFailure(e);
    console.error('paddle_checkout_failed', JSON.stringify({ ...f.log, env: penv, interval: body.interval, priceId: price.paddle_price_id }));
    // O browser recebe só o código/categoria reais (não uma mensagem genérica que esconde a causa).
    return json({ error: 'checkout_failed', reason: f.reason }, 502);
  }
};
