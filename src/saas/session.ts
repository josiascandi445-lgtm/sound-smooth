import { useCallback, useEffect, useState } from 'react';
import { buildEntitlements, type Entitlements } from '../../shared/entitlements';
import { FREE_FALLBACK } from './plans';
import { refreshNow, tokenAgeMs } from './auth';

export interface SessionUser { id: string; email: string | null; name: string | null }

export interface SubscriptionSummary {
  status: string;
  interval: 'month' | 'year' | null;
  currentPeriodStart: string | null;
  /** data de renovação (ou de fim, se cancelamento agendado) */
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
}

export type SessionState = 'loading' | 'ready' | 'degraded' | 'error' | 'expired';

export interface Session {
  /** estado da comunicação com /api/me */
  state: SessionState;
  /** código técnico (sem segredos) quando state='error', para diagnóstico */
  errorCode: string | null;
  user: SessionUser | null;
  role: string | null;
  status: 'active' | 'suspended';
  vipSource: 'subscription' | 'manual' | 'none';
  entitlements: Entitlements;
  subscription: SubscriptionSummary | null;
  loading: boolean;
  reload: () => void;
}

const BASE: Omit<Session, 'reload'> = { state: 'loading', errorCode: null, user: null, role: null, status: 'active', vipSource: 'none', entitlements: FREE_FALLBACK, subscription: null, loading: true };

/**
 * Sessão da aplicação. O plano vem sempre de /api/me (o backend decide, com o token do utilizador).
 * Em `npm run dev` pode simular VIP com localStorage 'ss-dev-plan'='vip'; essa linha é removida do build de produção.
 */
export function useSession(accessToken: string | null, authReady: boolean): Session {
  const [state, setState] = useState<Omit<Session, 'reload'>>(BASE);
  const [n, setN] = useState(0);
  const reload = useCallback(() => setN((x) => x + 1), []);

  useEffect(() => {
    if (!authReady) return;
    let alive = true;
    (async () => {
      let next: Partial<Omit<Session, 'reload'>> = { state: 'ready', errorCode: null, user: null, role: null, status: 'active', vipSource: 'none', entitlements: FREE_FALLBACK, subscription: null };
      if (accessToken) setState((s) => ({ ...s, state: 'loading' }));
      try {
        const r = await fetch('/api/me', { cache: 'no-store', headers: { accept: 'application/json', ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}) } });
        if (r.status === 401 && accessToken) {
          const code = ((await r.json().catch(() => ({}))) as { reason?: string }).reason ?? 'rejected';
          if (tokenAgeMs() < 60_000) {
            // token acabado de emitir e mesmo assim recusado: é um problema do servidor, não uma sessão expirada → mantém a sessão
            next.state = 'error'; next.errorCode = `token_recusado:${code}`;
          } else {
            const res = await refreshNow(); // tenta renovar; se renovar, o efeito volta a correr com o novo token
            if (res === 'refreshed') return;
            next.state = res === 'rejected' ? 'expired' : 'error';
            if (res === 'error') next.errorCode = 'refresh_indisponivel';
          }
        } else if (r.ok && (r.headers.get('content-type') ?? '').includes('json')) {
          const d = (await r.json()) as Partial<Session> & { degraded?: string | null };
          next = { state: d.degraded ? 'degraded' : 'ready', user: d.user ?? null, role: d.role ?? null, status: d.status ?? 'active', vipSource: d.vipSource ?? 'none', entitlements: d.entitlements ?? FREE_FALLBACK, subscription: d.subscription ?? null };
        } else if (accessToken) {
          next.state = 'error'; // 503 auth_unavailable, 403 email por confirmar, Functions indisponíveis…
          next.errorCode = ((await r.json().catch(() => ({}))) as { error?: string; reason?: string }).reason ?? `http_${r.status}`;
        }
      } catch {
        if (accessToken) { next.state = 'error'; next.errorCode = 'sem_rede'; } // sem rede / sem backend
      }
      if (import.meta.env.DEV) {
        try {
          if (localStorage.getItem('ss-dev-plan') === 'vip') next.entitlements = buildEntitlements('vip');
        } catch { /* ignora */ }
      }
      if (alive) setState((s) => ({ ...s, ...next, loading: false }));
    })();
    return () => { alive = false; };
  }, [accessToken, authReady, n]);

  return { ...state, reload };
}
