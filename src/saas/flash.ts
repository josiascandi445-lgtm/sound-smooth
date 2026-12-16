import { useSyncExternalStore } from 'react';
// Aviso de uma só vez para o ecrã de entrada (ex.: "conta eliminada"). Só em memória; limpa-se quando há sessão.
let msg: string | null = null;
const subs = new Set<() => void>();
export const setFlash = (m: string | null) => { msg = m; subs.forEach((f) => f()); };
export const clearFlash = () => { if (msg !== null) setFlash(null); };
export const useFlash = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => msg);
