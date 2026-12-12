import type { PaddleEnvName } from '../../shared/paddleApi';

/** Variáveis de ambiente / segredos do Cloudflare. Nunca vão para o frontend nem para o repositório. */
export interface Env {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  /** SEGREDO. Só no backend. */
  SUPABASE_SERVICE_ROLE_KEY?: string;
  /** 'sandbox' (Pages Preview) ou 'live' (Pages Production). Por defeito: sandbox (falha segura, sem cobranças reais). */
  PADDLE_ENV?: string;
  /** SEGREDO. Chave de API do servidor. */
  PADDLE_API_KEY?: string;
  /** Público por natureza (client-side token), mas vem da configuração para separar ambientes. */
  PADDLE_CLIENT_TOKEN?: string;
  /** SEGREDO. Chave secreta do destino de notificações (pdl_ntfset_...). */
  PADDLE_WEBHOOK_SECRET?: string;
  /** SEGREDO/protegido. Email que pode tornar-se o PRIMEIRO administrador (só se ainda não houver nenhum). */
  ADMIN_BOOTSTRAP_EMAIL?: string;
}

export const paddleEnvName = (env: Env): PaddleEnvName => (env.PADDLE_ENV === 'live' ? 'live' : 'sandbox');

export const supabaseConfigured = (env: Env): boolean => !!(env.SUPABASE_URL && env.SUPABASE_ANON_KEY && env.SUPABASE_SERVICE_ROLE_KEY);

export const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
