import { useEffect, useState } from 'react';
import { PLANS, type Plan, type PlanId } from './plans';

export interface SessionUser {
  id: string;
  email?: string;
}

export interface Session {
  user: SessionUser | null;
  plan: Plan;
  loading: boolean;
}

/**
 * Sessão da aplicação. Sem autenticação nesta versão: /api/me devolve sempre utilizador anónimo + plano free.
 * Quando houver login, só /api/me (functions/api/me.ts) precisa de mudar; o frontend já consome este contrato.
 */
export function useSession(): Session {
  const [state, setState] = useState<Session>({ user: null, plan: PLANS.free, loading: true });

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch('/api/me', { headers: { accept: 'application/json' } });
        if (r.ok && (r.headers.get('content-type') ?? '').includes('json')) {
          const data = (await r.json()) as { user: SessionUser | null; plan: PlanId };
          if (alive) setState({ user: data.user, plan: PLANS[data.plan] ?? PLANS.free, loading: false });
          return;
        }
      } catch {
        /* sem backend (npm run dev): assume anónimo/free */
      }
      if (alive) setState((s) => ({ ...s, loading: false }));
    })();
    return () => { alive = false; };
  }, []);

  return state;
}
