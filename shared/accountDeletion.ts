/**
 * Regras da eliminação de conta (puras, sem rede): quando é seguro eliminar e o que o pedido tem de conter.
 * Princípio: só se elimina quando NÃO pode haver cobranças futuras. Em caso de dúvida, bloqueia (falha em segurança).
 */

export const DELETE_CONFIRM_WORD = 'ELIMINAR';

/** Vista mínima de uma subscrição, tal como a Paddle a reporta. */
export interface PaddleSubView {
  id: string;
  status: string;
  /** há um cancelamento agendado para o fim do período pago (a subscrição continua ativa até lá) */
  scheduledCancel: boolean;
  periodEnd: string | null;
}

/**
 * ended            — `canceled`: terminada, sem cobranças futuras.
 * cancel_scheduled — cancelada mas AINDA ativa até ao fim do período pago (não é "terminada").
 * open             — qualquer outro estado (active, trialing, past_due, paused, desconhecido): pode haver cobranças.
 */
export type SubVerdict = 'ended' | 'cancel_scheduled' | 'open';

export function classifySubscription(s: PaddleSubView): SubVerdict {
  if (s.status === 'canceled') return 'ended';
  if (s.scheduledCancel && s.status === 'active') return 'cancel_scheduled';
  return 'open';
}

export type BlockerCode = 'subscription_open' | 'subscription_cancel_scheduled' | 'billing_unverifiable' | 'last_admin' | 'account_suspended';
export interface Blocker { code: BlockerCode; /** data (ISO) em que o bloqueio deixa de existir, quando se sabe */ until?: string | null }

export interface DeletionInput {
  subs: PaddleSubView[];
  /** não foi possível confirmar o estado de cobrança (Paddle inacessível, chave em falta, dados inconsistentes) */
  unverifiable: boolean;
  suspended: boolean;
  lastAdmin: boolean;
}

export function evaluateDeletion(i: DeletionInput): { canDelete: boolean; blockers: Blocker[] } {
  const blockers: Blocker[] = [];
  if (i.suspended) blockers.push({ code: 'account_suspended' });
  if (i.unverifiable) blockers.push({ code: 'billing_unverifiable' });
  const verdicts = i.subs.map((s) => ({ s, v: classifySubscription(s) }));
  if (verdicts.some((x) => x.v === 'open')) blockers.push({ code: 'subscription_open' });
  const sched = verdicts.filter((x) => x.v === 'cancel_scheduled');
  if (sched.length) {
    const ends = sched.map((x) => x.s.periodEnd).filter((d): d is string => !!d).sort();
    blockers.push({ code: 'subscription_cancel_scheduled', until: ends.length ? ends[ends.length - 1] : null });
  }
  if (i.lastAdmin) blockers.push({ code: 'last_admin' });
  return { canDelete: blockers.length === 0, blockers };
}

/** Texto para o utilizador (PT-PT). */
export function blockerMessage(b: Blocker, fmtDate: (iso: string) => string = (d) => d): string {
  switch (b.code) {
    case 'subscription_open': return 'Tem uma subscrição por cancelar. Cancele-a no portal da Paddle e volte aqui: só se pode eliminar a conta depois de a Paddle confirmar o cancelamento.';
    case 'subscription_cancel_scheduled': return `A subscrição está cancelada, mas o período já pago ${b.until ? `só termina em ${fmtDate(b.until)}` : 'ainda não terminou'}. Mantém o VIP até lá. Pode eliminar a conta depois dessa data.`;
    case 'billing_unverifiable': return 'Não foi possível confirmar o estado da sua subscrição na Paddle. Por segurança, a eliminação fica indisponível. Tente novamente dentro de instantes.';
    case 'last_admin': return 'Esta conta é a única de administração. Atribua primeiro a função a outra conta.';
    case 'account_suspended': return 'Esta conta está suspensa. Contacte o suporte para pedir a eliminação.';
  }
}

export function validateDeleteBody(b: unknown): { ok: true; password: string } | { ok: false; error: 'bad_request' | 'bad_confirmation' } {
  const o = (b && typeof b === 'object' ? b : {}) as { password?: unknown; confirm?: unknown };
  if (typeof o.password !== 'string' || !o.password || o.password.length > 256) return { ok: false, error: 'bad_request' };
  if (typeof o.confirm !== 'string' || o.confirm.trim() !== DELETE_CONFIRM_WORD) return { ok: false, error: 'bad_confirmation' };
  return { ok: true, password: o.password };
}

/** SHA-256 (hex) do id do utilizador: identificador do pedido no registo, sem guardar o id nem o e-mail. */
export async function subjectHash(userId: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(userId));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
