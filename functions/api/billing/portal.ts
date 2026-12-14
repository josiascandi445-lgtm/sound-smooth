/// <reference types="@cloudflare/workers-types" />
// POST /api/billing/portal {intent:'overview'|'cancel'|'payment'} — link temporário do Customer Portal da Paddle.
// A cancelação é feita no portal; o estado só muda quando o webhook chegar.
import { createPortalSession, describePaddleFailure } from '../../../shared/paddleApi';
import { loadAccount } from '../../_lib/account';
import { json, paddleEnvName, type Env } from '../../_lib/env';
import { Supabase, eq } from '../../_lib/supabase';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.PADDLE_API_KEY) return json({ error: 'not_configured' }, 503);
  const account = await loadAccount(request, env);
  if (!account) return json({ error: 'auth_required' }, 401);

  const body = (await request.json().catch(() => ({}))) as { intent?: string };
  const intent = body.intent === 'cancel' || body.intent === 'payment' ? body.intent : 'overview';

  const penv = paddleEnvName(env);
  const cust = (await new Supabase(env).select<{ paddle_customer_id: string }>('paddle_customers', `user_id=${eq(account.user.id)}&environment=${eq(penv)}&select=paddle_customer_id&limit=1`))[0];
  if (!cust) return json({ error: 'no_customer' }, 404);

  try {
    const links = await createPortalSession(
      { env: penv, apiKey: env.PADDLE_API_KEY },
      { customerId: cust.paddle_customer_id, subscriptionIds: account.activeSubscriptionId ? [account.activeSubscriptionId] : [] },
    );
    const url = intent === 'cancel' ? links.cancel : intent === 'payment' ? links.updatePaymentMethod : links.overview;
    return json({ url: url ?? links.overview });
  } catch (e) {
    const f = describePaddleFailure(e);
    console.error('paddle_portal_failed', JSON.stringify({ ...f.log, env: penv, intent }));
    return json({ error: 'portal_failed', reason: f.reason }, 502);
  }
};
