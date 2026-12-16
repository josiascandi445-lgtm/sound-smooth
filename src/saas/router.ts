import { useEffect, useState } from 'react';

/** Rotas por hash (#/conta, #/admin...). O player fica sempre montado por baixo; as vistas abrem por cima. */
export type Route = '' | '/entrar' | '/conta' | '/conta/plano' | '/conta/pagamentos' | '/conta/definicoes' | '/conta/seguranca' | '/admin' | '/redefinir';
const known: Route[] = ['/entrar', '/conta', '/conta/plano', '/conta/pagamentos', '/conta/definicoes', '/conta/seguranca', '/admin', '/redefinir'];
export const isAccountRoute = (r: Route): boolean => r === '/conta' || r.startsWith('/conta/');

const read = (): Route => {
  const h = window.location.hash.replace(/^#/, '');
  return (known as string[]).includes(h) ? (h as Route) : '';
};
export const go = (r: Route) => { window.location.hash = r; };
export const home = () => { history.pushState(null, '', window.location.pathname + window.location.search); window.dispatchEvent(new HashChangeEvent('hashchange')); };

export function useRoute(): Route {
  const [r, setR] = useState<Route>(read);
  useEffect(() => {
    const f = () => setR(read());
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return r;
}
