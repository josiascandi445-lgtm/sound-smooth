import { useEffect, useState } from 'react';
import { buildEntitlements, type Entitlements } from '../../shared/entitlements';
import { FREE_FALLBACK } from './plans';

export interface SessionUser {
  id: string;
  email?: string;
}

export interface SubscriptionSummary {
  status: string;
  interval: 'month' | 'year' | null;
  currentPeriodStart: string | null;
  /** data de renovação (ou de fim, se cancelamento agendado) */
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
}

export interface Session {
  user: SessionUser | null;
  entitlements: Entitlements;
  subscription: SubscriptionSummary | null;
  loading: boolean;
}

/**
 * Sessão da aplicação. O plano vem sempre de /api/me (o backend decide).
 * Em `npm run dev` pode simular VIP com localStorage 'ss-dev-plan'='vip'; essa linha é removida do build de produção.
 */
export function useSession(): Session {
  const [state, setState] = useState<Session>({ user: null, entitlements: FREE_FALLBACK, subscription: null, loading: true });

  useEffect(() => {
    let alive = true;
    (async () => {
      let next: Partial<Session> = {};
      try {
        const r = await fetch('/api/me', { headers: { accept: 'application/json' } });
        if (r.ok && (r.headers.get('content-type') ?? '').includes('json')) {
          const d = (await r.json()) as { user: SessionUser | null; entitlements: Entitlements; subscription: SubscriptionSummary | null };
          next = { user: d.user, entitlements: d.entitlements ?? FREE_FALLBACK, subscription: d.subscription ?? null };
        }
      } catch {
        /* sem backend: FREE */
      }
      if (import.meta.env.DEV) {
        try {
          if (localStorage.getItem('ss-dev-plan') === 'vip') next.entitlements = buildEntitlements('vip');
        } catch { /* ignora */ }
      }
      if (alive) setState((s) => ({ ...s, ...next, loading: false }));
    })();
    return () => { alive = false; };
  }, []);

  return state;
}
