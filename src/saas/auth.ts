// Autenticação Supabase (GoTrue) por REST, sem SDK. Usa só a chave ANON (pública). A service role nunca chega aqui.
// A sessão fica em localStorage (conveniência por browser) e é renovada automaticamente. O acesso real é decidido no backend.
import { useSyncExternalStore } from 'react';

export interface AuthUser { id: string; email: string; name: string | null }
export interface AuthSession { accessToken: string; refreshToken: string; expiresAt: number; user: AuthUser }
interface Cfg { enabled: boolean; url?: string; anonKey?: string }

const KEY = 'ss-auth';
type State = { session: AuthSession | null; ready: boolean; enabled: boolean; recovering: boolean; expired: boolean };
let state: State = { session: null, ready: false, enabled: false, recovering: false, expired: false };
const subs = new Set<() => void>();
const set = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };

let cfg: Cfg | null = null;
async function config(): Promise<Cfg> {
  if (cfg) return cfg;
  try {
    const r = await fetch('/api/auth/config');
    if (r.ok && (r.headers.get('content-type') ?? '').includes('json')) cfg = (await r.json()) as Cfg;
    else return { enabled: false }; // não guarda a falha: a próxima chamada tenta de novo
  } catch { return { enabled: false }; }
  return cfg;
}

export class AuthError extends Error {
  constructor(public code: string, message: string, public httpStatus = 0) { super(message); }
}
const MESSAGES: Record<string, string> = {
  invalid_credentials: 'Email ou palavra-passe incorretos.',
  email_not_confirmed: 'Confirme o seu email antes de entrar. Verifique a caixa de entrada e o spam.',
  weak_password: 'A palavra-passe é demasiado fraca. Use pelo menos 8 caracteres.',
  over_email_send_rate_limit: 'Foram pedidos demasiados emails. Aguarde alguns minutos e tente de novo.',
  over_request_rate_limit: 'Demasiados pedidos. Aguarde um momento.',
  user_banned: 'Esta conta está suspensa. Contacte o suporte.',
  same_password: 'A nova palavra-passe tem de ser diferente da anterior.',
  not_configured: 'As contas ainda não estão disponíveis neste momento.',
};

async function call(path: string, init: { method?: string; body?: unknown; token?: string } = {}): Promise<Record<string, unknown>> {
  const c = await config();
  if (!c.enabled || !c.url || !c.anonKey) throw new AuthError('not_configured', MESSAGES.not_configured);
  const r = await fetch(`${c.url.replace(/\/$/, '')}/auth/v1${path}`, {
    method: init.method ?? 'POST',
    // chave nova (sb_publishable_…) não é JWT: vai só em `apikey`; o token do utilizador, quando existe, vai em Authorization
    headers: {
      apikey: c.anonKey,
      'content-type': 'application/json',
      ...(init.token ? { authorization: `Bearer ${init.token}` } : c.anonKey.startsWith('sb_') ? {} : { authorization: `Bearer ${c.anonKey}` }),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const text = await r.text();
  const data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  if (!r.ok) {
    const code = String(data.error_code ?? data.code ?? data.error ?? 'error');
    throw new AuthError(code, MESSAGES[code] ?? 'Não foi possível concluir o pedido. Tente novamente.', r.status);
  }
  return data;
}

function toSession(d: Record<string, unknown>): AuthSession | null {
  const u = d.user as { id?: string; email?: string; user_metadata?: { name?: string } } | undefined;
  if (typeof d.access_token !== 'string' || typeof d.refresh_token !== 'string' || !u?.id) return null;
  const exp = typeof d.expires_at === 'number' ? d.expires_at : Math.floor(Date.now() / 1000) + Number(d.expires_in ?? 3600);
  return { accessToken: d.access_token, refreshToken: d.refresh_token, expiresAt: exp, user: { id: u.id, email: u.email ?? '', name: u.user_metadata?.name ?? null } };
}

function persist(s: AuthSession | null) {
  try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch { /* sem armazenamento: a sessão dura só esta página */ }
}
let lastIssued = 0;
/** há quanto tempo (ms) o token atual foi emitido neste separador (Infinity se veio do armazenamento) */
export const tokenAgeMs = () => (lastIssued ? Date.now() - lastIssued : Infinity);
function apply(s: AuthSession | null) { if (s && s.accessToken !== state.session?.accessToken) lastIssued = Date.now(); persist(s); set({ session: s, recovering: false, ...(s ? { expired: false } : {}) }); schedule(); }

let timer: ReturnType<typeof setTimeout> | undefined;
function schedule() {
  clearTimeout(timer);
  const s = state.session;
  if (!s) return;
  const ms = Math.max(5_000, s.expiresAt * 1000 - Date.now() - 60_000);
  timer = setTimeout(() => { void refresh(); }, ms);
}

/** O refresh token foi mesmo recusado (e não apenas houve falha de rede, 429 ou 5xx)? */
const definitiveRefreshFailure = (e: unknown) =>
  e instanceof AuthError && (e.httpStatus === 400 || e.httpStatus === 401 || e.httpStatus === 403) &&
  !['over_request_rate_limit', 'not_configured'].includes(e.code);

let inflight: Promise<'refreshed' | 'rejected' | 'error'> | null = null;
/**
 * Renova a sessão com o refresh token. 'rejected' = o Supabase recusou o refresh token (sessão realmente inválida,
 * a sessão local é terminada); 'error' = falha temporária (a sessão local é mantida e tenta-se de novo mais tarde).
 */
export function refreshNow(): Promise<'refreshed' | 'rejected' | 'error'> {
  if (inflight) return inflight;
  const s = state.session;
  if (!s) return Promise.resolve('rejected');
  set({ recovering: true });
  inflight = (async () => {
    try {
      const next = toSession(await call('/token?grant_type=refresh_token', { body: { refresh_token: s.refreshToken } }));
      if (!next) throw new AuthError('bad_response', 'Resposta inesperada.', 500);
      apply(next);
      return 'refreshed' as const;
    } catch (e) {
      if (definitiveRefreshFailure(e)) { apply(null); set({ expired: true }); return 'rejected' as const; }
      set({ recovering: false });
      clearTimeout(timer); timer = setTimeout(() => { void refresh(); }, 30_000);
      return 'error' as const;
    } finally { inflight = null; }
  })();
  return inflight;
}
async function refresh(): Promise<void> { await refreshNow(); }

/** Lê tokens devolvidos nos links do email (confirmação / recuperação) e limpa o URL. */
function consumeHash(): { type: string | null; error: string | null } {
  const h = window.location.hash;
  if (!h.includes('access_token=') && !h.includes('error=')) return { type: null, error: null };
  const q = new URLSearchParams(h.replace(/^#\/?/, ''));
  const error = q.get('error_description') ?? q.get('error');
  const at = q.get('access_token'), rt = q.get('refresh_token');
  let type: string | null = null;
  if (at && rt) {
    type = q.get('type');
    const exp = Math.floor(Date.now() / 1000) + Number(q.get('expires_in') ?? 3600);
    const payload = (() => { try { return JSON.parse(atob(at.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { sub?: string; email?: string; user_metadata?: { name?: string } }; } catch { return null; } })();
    if (payload?.sub) apply({ accessToken: at, refreshToken: rt, expiresAt: exp, user: { id: payload.sub, email: payload.email ?? '', name: payload.user_metadata?.name ?? null } });
  }
  history.replaceState(null, '', window.location.pathname + window.location.search);
  return { type, error: error ? 'O link é inválido ou expirou. Peça um novo.' : null };
}

let booted = false;
export let bootResult: { type: string | null; error: string | null } = { type: null, error: null };

export async function initAuth(): Promise<void> {
  if (booted) return;
  booted = true;
  const c = await config();
  set({ enabled: !!c.enabled });
  if (c.enabled) {
    bootResult = consumeHash();
    if (!state.session) {
      try {
        const raw = localStorage.getItem(KEY);
        if (raw) {
          const s = JSON.parse(raw) as AuthSession;
          if (s?.accessToken && s?.refreshToken && s?.user?.id) set({ session: s });
        }
      } catch { /* ignora */ }
    }
    if (state.session && state.session.expiresAt * 1000 - Date.now() < 60_000) await refresh();
    else schedule();
  }
  set({ ready: true });
  // sincroniza entre separadores
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    try { set({ session: e.newValue ? (JSON.parse(e.newValue) as AuthSession) : null }); schedule(); } catch { /* ignora */ }
  });
}

const redirect = () => `${window.location.origin}/`;

export async function signUp(name: string, email: string, password: string): Promise<'confirm' | 'signed_in'> {
  const d = await call(`/signup?redirect_to=${encodeURIComponent(redirect())}`, { body: { email, password, data: { name } } });
  const s = toSession(d);
  if (s) { apply(s); return 'signed_in'; }
  return 'confirm'; // resposta igual para emails novos e já registados (não revela contas existentes)
}
export async function signIn(email: string, password: string): Promise<void> {
  const s = toSession(await call('/token?grant_type=password', { body: { email, password } }));
  if (!s) throw new AuthError('error', 'Não foi possível iniciar sessão.');
  apply(s);
}
export async function signOut(): Promise<void> {
  const s = state.session;
  apply(null);
  if (s) { try { await call('/logout', { token: s.accessToken }); } catch { /* sessão local já terminada */ } }
}
export async function recoverPassword(email: string): Promise<void> {
  await call(`/recover?redirect_to=${encodeURIComponent(redirect())}`, { body: { email } });
}
/** reenvia o email de confirmação de registo */
export async function resendConfirmation(email: string): Promise<void> {
  await call(`/resend?redirect_to=${encodeURIComponent(redirect())}`, { body: { type: 'signup', email } });
}
export async function updatePassword(password: string): Promise<void> {
  const s = state.session;
  if (!s) throw new AuthError('auth_required', 'A sessão expirou. Peça um novo link.');
  await call('/user', { method: 'PUT', token: s.accessToken, body: { password } });
}

const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function useAuth() {
  const st = useSyncExternalStore(subscribe, () => state);
  // estado de autenticação explícito: checking → (authenticated | anonymous); recovering enquanto renova o token
  const status = !st.ready ? 'checking' : st.recovering ? 'recovering' : st.session ? 'authenticated' : 'anonymous';
  return { session: st.session, accessToken: st.session?.accessToken ?? null, ready: st.ready, enabled: st.enabled, expired: st.expired, status } as const;
}
