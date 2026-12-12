/// <reference types="@cloudflare/workers-types" />
// GET /api/auth/config — URL e chave ANON do Supabase (públicas por desenho; protegidas por RLS). Nunca a service role.
import { json, supabaseConfigured, type Env } from '../../_lib/env';

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  if (!supabaseConfigured(env)) return json({ enabled: false });
  return json({ enabled: true, url: env.SUPABASE_URL, anonKey: env.SUPABASE_ANON_KEY });
};
