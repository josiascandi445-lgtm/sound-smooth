/** Funcionalidade VIP que o utilizador Free tentou desbloquear (para a página do plano mostrar o contexto). Só guarda um identificador conhecido. */
const KEY = 'ss-unlock';
export type UnlockIntent = 'editletter' | 'editstar' | 'smartbg' | 'smartmove' | 'mediaedit' | 'cartoon';
export const FEATURE_LABEL: Record<UnlockIntent, string> = { editletter: 'Edit Letter', editstar: 'Edit Star', smartbg: 'Fundo Inteligente', smartmove: 'Movimento Inteligente', mediaedit: 'Media Edit', cartoon: 'Cartoon Singing' };

export function setUnlockIntent(i: UnlockIntent): void {
  try { sessionStorage.setItem(KEY, i); } catch { /* sem armazenamento: só se perde a mensagem de contexto */ }
}
export function readUnlockIntent(): UnlockIntent | null {
  try { const v = sessionStorage.getItem(KEY); return v === 'editletter' || v === 'editstar' || v === 'smartbg' || v === 'smartmove' || v === 'mediaedit' || v === 'cartoon' ? v : null; } catch { return null; }
}
export function clearUnlockIntent(): void {
  try { sessionStorage.removeItem(KEY); } catch { /* nada a limpar */ }
}
