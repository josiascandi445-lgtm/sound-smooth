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

/** Categoria do erro, para a interface e os logs distinguirem a origem sem adivinhar a causa. */
export type PaddleErrorKind =
  | 'configuration' // chave no ambiente errado/mal formada, link de pagamento ou domínio por aprovar
  | 'authentication' // 401: chave inválida
  | 'permission' // 403: chave sem permissões
  | 'not_found' // 404: preço, cliente ou subscrição inexistente nesta conta/ambiente
  | 'validation' // 400/422: pedido recusado por dados inválidos
  | 'rate_limit' // 429
  | 'server' // 5xx da Paddle
  | 'network' // sem resposta da Paddle
  | 'unknown';

export interface PaddleFieldError { field: string; detail: string }

export class PaddleApiError extends Error {
  readonly kind: PaddleErrorKind;
  constructor(
    public status: number,
    public code: string | undefined,
    message: string,
    public meta: { requestId?: string; fieldErrors?: PaddleFieldError[]; kind?: PaddleErrorKind } = {},
  ) {
    super(message);
    this.name = 'PaddleApiError';
    this.kind = meta.kind ?? classifyPaddleError(status, code);
  }
}

/** Códigos da Paddle que indicam configuração da conta (não do pedido). Documentados pela Paddle. */
const CONFIG_CODES = /^(transaction_default_checkout_url_not_set|transaction_checkout_url_domain_is_not_approved|api_key_env_mismatch|api_key_malformed)$/;

export function classifyPaddleError(status: number, code?: string): PaddleErrorKind {
  if (code && CONFIG_CODES.test(code)) return 'configuration';
  if (code === 'network_error') return 'network';
  if (status === 401) return 'authentication';
  if (status === 403) return 'permission';
  if (status === 404) return 'not_found';
  if (status === 429) return 'rate_limit';
  if (status === 400 || status === 422) return 'validation';
  if (status >= 500) return 'server';
  return 'unknown';
}

/** Remove de qualquer texto o que não pode ir para logs: chaves, tokens, e-mails e identificadores de utilizador. */
export function sanitizeForLog(text: string, max = 300): string {
  return text
    .replace(/Bearer\s+\S+/gi, 'Bearer [redigido]')
    .replace(/\bpdl_[A-Za-z0-9_]+/g, '[chave]')
    .replace(/\b(?:live|test)_[A-Za-z0-9]{16,}\b/g, '[token]')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[id]')
    .slice(0, max);
}

export interface PaddleFailure {
  /** linha estruturada para os logs do servidor (já sanitizada) */
  log: { status: number; code: string; kind: PaddleErrorKind; detail: string; requestId?: string; fields?: PaddleFieldError[]; errorName?: string };
  /** o que pode seguir para o browser: só códigos, nunca texto livre da Paddle */
  reason: { kind: PaddleErrorKind; status: number; code: string; requestId?: string };
}

export function describePaddleFailure(e: unknown): PaddleFailure {
  if (e instanceof PaddleApiError) {
    const code = e.code ?? 'unknown';
    const requestId = e.meta.requestId ? sanitizeForLog(e.meta.requestId, 80) : undefined;
    return {
      log: {
        status: e.status, code, kind: e.kind, detail: sanitizeForLog(e.message), requestId,
        fields: e.meta.fieldErrors?.slice(0, 10).map((f) => ({ field: sanitizeForLog(f.field, 80), detail: sanitizeForLog(f.detail, 200) })),
      },
      reason: { kind: e.kind, status: e.status, code, requestId },
    };
  }
  const name = e instanceof Error ? e.name : typeof e;
  return {
    log: { status: 0, code: 'internal_error', kind: 'unknown', detail: sanitizeForLog(e instanceof Error ? e.message : String(e)), errorName: name },
    reason: { kind: 'unknown', status: 0, code: 'internal_error' },
  };
}

/** Chaves de API trazem `sdbx` (sandbox) ou `live`. Impede usar uma chave no ambiente errado ou colada com espaços. */
export function assertKeyMatchesEnv(env: PaddleEnvName, apiKey: string): void {
  if (apiKey !== apiKey.trim() || /\s/.test(apiKey)) {
    throw new PaddleApiError(0, 'api_key_malformed', 'PADDLE_API_KEY contém espaços ou quebras de linha (volte a colar só a chave).');
  }
  const isSandboxKey = apiKey.includes('_sdbx_');
  const isLiveKey = apiKey.includes('_live_');
  if (env === 'sandbox' && !isSandboxKey) {
    throw new PaddleApiError(0, 'api_key_env_mismatch', 'PADDLE_API_KEY não é uma chave sandbox (esperado "sdbx"). Não use o token de cliente nem uma chave live.');
  }
  if (env === 'live' && !isLiveKey) {
    throw new PaddleApiError(0, 'api_key_env_mismatch', 'PADDLE_API_KEY não é uma chave live (esperado "live").');
  }
}

interface PaddleErrorBody {
  data?: unknown;
  error?: { code?: string; detail?: string; errors?: { field?: string; message?: string }[] };
  meta?: { request_id?: string };
}

async function call<T>(cfg: PaddleApiConfig, method: string, path: string, body?: unknown): Promise<T> {
  assertKeyMatchesEnv(cfg.env, cfg.apiKey);
  const f = cfg.fetchFn ?? fetch;
  let res: Response;
  try {
    res = await f(`${paddleBaseUrl(cfg.env)}${path}`, {
      method,
      headers: { authorization: `Bearer ${cfg.apiKey}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    throw new PaddleApiError(0, 'network_error', `Sem resposta da Paddle (${e instanceof Error ? e.name : 'erro'}).`);
  }
  const text = await res.text().catch(() => '');
  let parsed: PaddleErrorBody = {};
  let isJson = true;
  try { parsed = text ? (JSON.parse(text) as PaddleErrorBody) : {}; } catch { isJson = false; }
  const requestId = parsed.meta?.request_id;
  if (!res.ok || !parsed.data) {
    const fieldErrors = parsed.error?.errors?.map((x) => ({ field: String(x.field ?? ''), detail: String(x.message ?? '') }));
    const detail = parsed.error?.detail ?? (isJson ? `Paddle API ${res.status}` : `Resposta não JSON da Paddle (${res.status}): ${text.slice(0, 200)}`);
    const code = parsed.error?.code ?? (res.ok ? 'empty_response' : isJson ? undefined : 'non_json_response');
    throw new PaddleApiError(res.status, code, detail, { requestId, fieldErrors });
  }
  return parsed.data as T;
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

export interface PaddleCustomer { id: string; email?: string; status?: string }

/** Clientes Paddle com este e-mail (a Paddle compara o e-mail sem distinguir maiúsculas). */
export function findPaddleCustomersByEmail(cfg: PaddleApiConfig, email: string): Promise<PaddleCustomer[]> {
  return call<PaddleCustomer[]>(cfg, 'GET', `/customers?email=${encodeURIComponent(email)}`);
}

export function createPaddleCustomer(cfg: PaddleApiConfig, args: { email: string; userId: string }): Promise<PaddleCustomer> {
  return call<PaddleCustomer>(cfg, 'POST', '/customers', { email: args.email, custom_data: { user_id: args.userId } });
}

export type CheckoutCustomer = { customerId: string } | { conflict: 'customer_belongs_to_another_account' };

/**
 * Cliente Paddle a usar no checkout de uma conta que ainda não tem ligação guardada. O e-mail vem SEMPRE da conta autenticada
 * (nunca do browser): procura o cliente com esse e-mail ou cria-o. Como a transação passa a levar este customer_id, o checkout
 * já não pergunta nem aceita outro e-mail para esta compra. Se o cliente encontrado pertence a OUTRA conta, recusa.
 * `ownerOf` devolve o utilizador ligado a esse cliente (paddle_customers) ou null.
 */
export async function resolveCheckoutCustomer(
  cfg: PaddleApiConfig,
  args: { email: string; userId: string; ownerOf: (paddleCustomerId: string) => Promise<string | null> },
): Promise<CheckoutCustomer> {
  const wanted = args.email.trim().toLowerCase();
  const pick = (list: PaddleCustomer[]) => list.find((c) => c.email?.trim().toLowerCase() === wanted && c.status !== 'archived');
  let c = pick(await findPaddleCustomersByEmail(cfg, args.email.trim()));
  if (!c) {
    try { c = await createPaddleCustomer(cfg, { email: args.email.trim(), userId: args.userId }); } catch (e) {
      // 409 = o e-mail passou a existir entretanto (corrida) → voltar a procurar
      if (!(e instanceof PaddleApiError) || e.status !== 409) throw e;
      c = pick(await findPaddleCustomersByEmail(cfg, args.email.trim()));
      if (!c) throw e;
    }
  }
  const owner = await args.ownerOf(c.id);
  if (owner && owner !== args.userId) return { conflict: 'customer_belongs_to_another_account' };
  return { customerId: c.id };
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

/* ------------------- subscrições (verificação antes de eliminar uma conta) ------------------- */

export interface PaddleSubscriptionInfo { id: string; status: string; customerId: string | null; scheduledCancel: boolean; periodEnd: string | null }

type RawSub = {
  id?: string; status?: string; customer_id?: string;
  scheduled_change?: { action?: string; effective_at?: string } | null;
  current_billing_period?: { ends_at?: string } | null;
};
const toSubInfo = (r: RawSub): PaddleSubscriptionInfo => ({
  id: String(r.id ?? ''), status: String(r.status ?? 'unknown'), customerId: r.customer_id ?? null,
  scheduledCancel: r.scheduled_change?.action === 'cancel',
  periodEnd: r.scheduled_change?.action === 'cancel' ? (r.scheduled_change.effective_at ?? r.current_billing_period?.ends_at ?? null) : (r.current_billing_period?.ends_at ?? null),
});

/** Estado real de uma subscrição na Paddle (fonte de verdade, não a nossa cópia). */
export async function getPaddleSubscription(cfg: PaddleApiConfig, id: string): Promise<PaddleSubscriptionInfo> {
  return toSubInfo(await call<RawSub>(cfg, 'GET', `/subscriptions/${encodeURIComponent(id)}`));
}

/** Todas as subscrições (qualquer estado) dos clientes indicados: apanha também as que nunca chegaram à nossa BD. */
export async function listPaddleSubscriptions(cfg: PaddleApiConfig, customerIds: string[]): Promise<PaddleSubscriptionInfo[]> {
  if (!customerIds.length) return [];
  const q = `customer_id=${customerIds.map(encodeURIComponent).join(',')}&per_page=200`;
  const d = await call<RawSub[]>(cfg, 'GET', `/subscriptions?${q}`);
  return (Array.isArray(d) ? d : []).map(toSubInfo);
}
