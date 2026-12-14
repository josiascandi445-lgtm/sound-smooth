// Paddle.js no frontend. Só usa o client-side token (público por desenho). Nunca recebe segredos.
// Abrir o checkout NÃO concede VIP: o VIP só chega via webhook verificado; aqui apenas se espera pela confirmação do servidor.

interface PaddleJs {
  Environment: { set(env: 'sandbox'): void };
  Initialize(opts: { token: string; eventCallback?: (e: { name?: string }) => void }): void;
  Checkout: { open(opts: { transactionId: string; settings?: Record<string, unknown> }): void };
}
declare global { interface Window { Paddle?: PaddleJs } }

export interface BillingConfig {
  enabled: boolean;
  environment?: 'sandbox' | 'live';
  clientToken?: string;
  prices?: { interval: 'month' | 'year'; amount: string | null; currency_code: string | null }[];
}

let loading: Promise<PaddleJs> | null = null;
let initialised = false;
let onCompleted: (() => void) | null = null;

function loadScript(): Promise<PaddleJs> {
  if (window.Paddle) return Promise.resolve(window.Paddle);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.paddle.com/paddle/v2/paddle.js'; // diretamente do CDN da Paddle (requisito da Paddle)
    s.async = true;
    s.onload = () => (window.Paddle ? resolve(window.Paddle) : reject(new Error('paddle_missing')));
    s.onerror = () => { loading = null; reject(new Error('paddle_load_failed')); };
    document.head.appendChild(s);
  });
  return loading;
}

export async function getBillingConfig(): Promise<BillingConfig> {
  try {
    const r = await fetch('/api/billing/config');
    return r.ok ? ((await r.json()) as BillingConfig) : { enabled: false };
  } catch { return { enabled: false }; }
}

async function init(cfg: BillingConfig): Promise<PaddleJs> {
  const paddle = await loadScript();
  if (!initialised) { // Initialize só uma vez por página
    if (cfg.environment === 'sandbox') paddle.Environment.set('sandbox'); // antes de Initialize; em produção não se chama
    paddle.Initialize({ token: cfg.clientToken!, eventCallback: (e) => { if (e?.name === 'checkout.completed') onCompleted?.(); } });
    initialised = true;
  }
  return paddle;
}

/** Aguarda que o servidor confirme o VIP (via webhook). Devolve true se confirmou dentro do tempo. */
export async function waitForVip(accessToken: string, tries = 20, everyMs = 2000): Promise<boolean> {
  for (let i = 0; i < tries; i++) {
    await new Promise((r) => setTimeout(r, everyMs));
    try {
      const r = await fetch('/api/me', { headers: { authorization: `Bearer ${accessToken}` } });
      if (r.ok && (await r.json()).entitlements?.plan === 'vip') return true;
    } catch { /* tenta de novo */ }
  }
  return false;
}

/** Cria a transação no servidor e abre o checkout. `onPaid` corre quando o servidor já confirma o VIP. */
export async function startCheckout(accessToken: string, interval: 'month' | 'year', onPaid: () => void): Promise<void> {
  const cfg = await getBillingConfig();
  if (!cfg.enabled || !cfg.clientToken) throw new Error('billing_disabled');
  const r = await fetch('/api/billing/checkout', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ interval }),
  });
  if (!r.ok) throw await billingError(r, 'checkout_failed');
  const { transactionId } = (await r.json()) as { transactionId: string };
  const paddle = await init(cfg);
  onCompleted = () => { void waitForVip(accessToken).then((ok) => ok && onPaid()); };
  paddle.Checkout.open({ transactionId });
}

/** Link temporário do Customer Portal (nunca guardar em cache). */
export async function openPortal(accessToken: string, intent: 'overview' | 'cancel' | 'payment' = 'overview'): Promise<void> {
  const r = await fetch('/api/billing/portal', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ intent }),
  });
  if (!r.ok) throw await billingError(r, 'portal_failed');
  const { url } = (await r.json()) as { url: string };
  window.open(url, '_blank', 'noopener');
}

/* ------------------------- erros de pagamento legíveis ------------------------- */

export interface BillingReason { kind: string; status: number; code: string; requestId?: string }

export class BillingError extends Error {
  constructor(message: string, public httpStatus: number, public reason?: BillingReason) { super(message); this.name = 'BillingError'; }
}

async function billingError(r: Response, fallback: string): Promise<BillingError> {
  const b = (await r.json().catch(() => ({}))) as { error?: string; reason?: BillingReason };
  return new BillingError(b.error ?? fallback, r.status, b.reason);
}

/** Texto para o utilizador. Mostra sempre o código real; só afirma uma causa quando o código a identifica. */
export function explainBillingError(e: unknown, what: 'checkout' | 'portal' = 'checkout'): string {
  const act = what === 'checkout' ? 'iniciar o pagamento' : 'abrir o portal de pagamentos';
  if (!(e instanceof BillingError)) {
    if (e instanceof Error && e.message === 'billing_disabled') return 'Os pagamentos ainda não estão ativos.';
    return `Não foi possível ${act}.`;
  }
  const code = e.reason ? `${e.reason.status ? `${e.reason.status} ` : ''}${e.reason.code}` : e.message;
  const tail = ` (código: ${code}${e.reason?.requestId ? `, pedido ${e.reason.requestId}` : ''})`;
  switch (e.message) {
    case 'price_not_configured': return 'O preço do VIP ainda não está configurado.' + tail;
    case 'already_vip': return 'A sua conta já tem o plano VIP.';
    case 'account_suspended': return 'A conta está suspensa.';
    case 'no_customer': return 'Ainda não existe nenhum pagamento associado à conta.';
    case 'not_configured': return 'Os pagamentos não estão configurados no servidor.' + tail;
    case 'auth_required': return 'A sessão terminou. Inicie sessão e tente de novo.';
  }
  const rs = e.reason;
  if (!rs) return `Não foi possível ${act}.` + tail;
  if (rs.code === 'transaction_default_checkout_url_not_set') return 'A Paddle recusou: falta definir o "Default payment link" nas definições de checkout.' + tail;
  if (rs.code === 'transaction_checkout_url_domain_is_not_approved') return 'A Paddle recusou: o domínio do site ainda não está aprovado nas definições de checkout.' + tail;
  switch (rs.kind) {
    case 'configuration': return 'Configuração dos pagamentos incorreta no servidor (chave da Paddle).' + tail;
    case 'authentication': return 'A Paddle não aceitou a chave de API do servidor.' + tail;
    case 'permission': return 'A chave de API da Paddle não tem permissões para esta operação.' + tail;
    case 'not_found': return what === 'checkout' ? 'A Paddle não encontrou o preço configurado nesta conta Sandbox.' + tail : 'A Paddle não encontrou o cliente ou a subscrição.' + tail;
    case 'validation': return 'A Paddle recusou os dados do pedido.' + tail;
    case 'rate_limit': return 'Demasiados pedidos à Paddle. Tente daqui a pouco.' + tail;
    case 'network': return 'O servidor não conseguiu contactar a Paddle.' + tail;
    case 'server': return 'A Paddle está com problemas neste momento.' + tail;
    default: return `Não foi possível ${act}.` + tail;
  }
}
