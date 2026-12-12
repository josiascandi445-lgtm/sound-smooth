/// <reference types="@cloudflare/workers-types" />
// GET /api/status — diagnóstico de configuração. Devolve APENAS booleanos (nunca valores nem segredos).
// Serve para perceber porque algo não funciona (variável em falta, migração por correr) sem abrir logs.
import { json, paddleEnvName, supabaseConfigured, type Env } from '../_lib/env';
import { Supabase } from '../_lib/supabase';

const TABLES = ['profiles', 'plans', 'plan_prices', 'subscriptions', 'paddle_customers', 'paddle_events', 'transactions', 'admin_roles', 'audit_log', 'user_preferences', 'manual_plan_grants'];

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  const supa = {
    url: !!env.SUPABASE_URL, publishableKey: !!env.SUPABASE_ANON_KEY, secretKey: !!env.SUPABASE_SERVICE_ROLE_KEY,
    authReachable: false, tables: {} as Record<string, boolean>, migrationsApplied: false,
  };
  if (supabaseConfigured(env)) {
    const db = new Supabase(env);
    try {
      const r = await fetch(`${env.SUPABASE_URL!.replace(/\/$/, '')}/auth/v1/health`, { headers: { apikey: env.SUPABASE_ANON_KEY! } });
      supa.authReachable = r.ok;
    } catch { /* inacessível */ }
    await Promise.all(TABLES.map(async (t) => { supa.tables[t] = await db.select(t, 'select=*&limit=1').then(() => true, () => false); }));
    supa.migrationsApplied = TABLES.every((t) => supa.tables[t]);
  }
  return json({
    supabase: supa,
    paddle: { environment: paddleEnvName(env), apiKey: !!env.PADDLE_API_KEY, clientToken: !!env.PADDLE_CLIENT_TOKEN, webhookSecret: !!env.PADDLE_WEBHOOK_SECRET },
    adminBootstrapConfigured: !!env.ADMIN_BOOTSTRAP_EMAIL,
  });
};
