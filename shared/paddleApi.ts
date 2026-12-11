/**
 * Cliente mínimo da API Paddle (só o que usamos). URLs base e autenticação confirmados na documentação:
 * sandbox https://sandbox-api.paddle.com, live https://api.paddle.com, cabeçalho `Authorization: Bearer <chave>`.
 * As chaves de API só existem no backend. Sandbox e live têm chaves diferentes e não se misturam.
 */
export type PaddleEnvName = 'sandbox' | 'live';

export interface PaddleApiConfig {
  env: PaddleEnvName;
  apiKey: string;
  fetchFn?: typeof fetch;
}

export const paddleBaseUrl = (env: PaddleEnvName) => (env === 'live' ? 'https://api.paddle.com' : 'https://sandbox-api.paddle.com');

export class PaddleApiError extends Error {
  constructor(public status: number, public code: string | undefined, message: string) {
    super(message);
  }
}

/** Chaves de API trazem `sdbx_` (sandbox) ou `live_`. Impede usar uma chave no ambiente errado. */
export function assertKeyMatchesEnv(env: PaddleEnvName, apiKey: string): void {
  const isSandboxKey = apiKey.includes('_sdbx_');
  const isLiveKey = apiKey.includes('_live_');
  if (env === 'sandbox' && !isSandboxKey) throw new Error('PADDLE_API_KEY não é uma chave sandbox (esperado "sdbx").');
  if (env === 'live' && !isLiveKey) throw new Error('PADDLE_API_KEY não é uma chave live (esperado "live").');
}

async function call<T>(cfg: PaddleApiConfig, method: string, path: string, body?: unknown): Promise<T> {
  assertKeyMatchesEnv(cfg.env, cfg.apiKey);
  const f = cfg.fetchFn ?? fetch;
  const res = await f(`${paddleBaseUrl(cfg.env)}${path}`, {
    method,
    headers: { authorization: `Bearer ${cfg.apiKey}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: { data?: T; error?: { code?: string; detail?: string } } = {};
  try { json = text ? JSON.parse(text) : {}; } catch { /* resposta não JSON */ }
  if (!res.ok || !json.data) {
    throw new PaddleApiError(res.status, json.error?.code, json.error?.detail ?? `Paddle API ${res.status}`);
  }
  return json.data;
}

/**
 * Cria a transação no SERVIDOR: preço e utilizador são decididos aqui, nunca pelo browser.
 * Sem customer_id a transação fica em rascunho e o checkout recolhe os dados do cliente.
 */
export async function createCheckoutTransaction(
  cfg: PaddleApiConfig,
  args: { priceId: string; userId: string; customerId?: string | null },
): Promise<{ id: string }> {
  const body: Record<string, unknown> = {
    items: [{ price_id: args.priceId, quantity: 1 }],
    custom_data: { user_id: args.userId },
    collection_mode: 'automatic',
  };
  if (args.customerId) body.customer_id = args.customerId;
  return call<{ id: string }>(cfg, 'POST', '/transactions', body);
}

export interface PortalLinks {
  overview: string | null;
  cancel: string | null;
  updatePaymentMethod: string | null;
}

/** Links temporários do portal do cliente: não guardar nem reutilizar, gerar sempre novos. */
export async function createPortalSession(
  cfg: PaddleApiConfig,
  args: { customerId: string; subscriptionIds: string[] },
): Promise<PortalLinks> {
  type R = {
    urls: {
      general?: { overview?: string };
      subscriptions?: { id: string; cancel_subscription?: string; update_subscription_payment_method?: string }[];
    };
  };
  const d = await call<R>(cfg, 'POST', `/customers/${encodeURIComponent(args.customerId)}/portal-sessions`, {
    subscription_ids: args.subscriptionIds,
  });
  const first = d.urls.subscriptions?.[0];
  return {
    overview: d.urls.general?.overview ?? null,
    cancel: first?.cancel_subscription ?? null,
    updatePaymentMethod: first?.update_subscription_payment_method ?? null,
  };
}
