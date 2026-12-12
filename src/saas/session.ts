import { useCallback, useEffect, useState } from 'react';
import { buildEntitlements, type Entitlements } from '../../shared/entitlements';
import { FREE_FALLBACK } from './plans';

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
  user: SessionUser | null;
  role: string | null;
  status: 'active' | 'suspended';
  vipSource: 'subscription' | 'manual' | 'none';
  entitlements: Entitlements;
  subscription: SubscriptionSummary | null;
  loading: boolean;
  reload: () => void;
}

const BASE: Omit<Session, 'reload'> = { state: 'loading', user: null, role: null, status: 'active', vipSource: 'none', entitlements: FREE_FALLBACK, subscription: null, loading: true };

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
      let next: Partial<Omit<Session, 'reload'>> = { state: 'ready', user: null, role: null, status: 'active', vipSource: 'none', entitlements: FREE_FALLBACK, subscription: null };
      if (accessToken) setState((s) => ({ ...s, state: 'loading' }));
      try {
        const r = await fetch('/api/me', { headers: { accept: 'application/json', ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}) } });
        if (r.status === 401 && accessToken) {
          next.state = 'expired'; // o token deixou de ser válido: o frontend pede novo início de sessão
        } else if (r.ok && (r.headers.get('content-type') ?? '').includes('json')) {
          const d = (await r.json()) as Partial<Session> & { degraded?: string | null };
          next = { state: d.degraded ? 'degraded' : 'ready', user: d.user ?? null, role: d.role ?? null, status: d.status ?? 'active', vipSource: d.vipSource ?? 'none', entitlements: d.entitlements ?? FREE_FALLBACK, subscription: d.subscription ?? null };
        } else if (accessToken) {
          next.state = 'error'; // resposta inesperada (ex.: Functions indisponíveis)
        }
      } catch {
        if (accessToken) next.state = 'error'; // sem rede / sem backend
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
