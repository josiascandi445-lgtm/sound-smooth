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
  if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'checkout_failed');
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
  if (!r.ok) throw new Error('portal_failed');
  const { url } = (await r.json()) as { url: string };
  window.open(url, '_blank', 'noopener');
}
