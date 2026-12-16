import type { Blocker } from '../../shared/accountDeletion';

export interface DeletionStatus {
  canDelete: boolean;
  blockers: Blocker[];
  subscriptions: { status: string; scheduledCancel: boolean; periodEnd: string | null }[];
}

export async function getDeletionStatus(accessToken: string): Promise<DeletionStatus> {
  const r = await fetch('/api/account/deletion', { cache: 'no-store', headers: { authorization: `Bearer ${accessToken}` } });
  if (!r.ok) throw new Error(`http_${r.status}`);
  return (await r.json()) as DeletionStatus;
}

export type DeleteOutcome =
  | { ok: true }
  | { ok: false; kind: 'blocked'; blockers: Blocker[] }
  | { ok: false; kind: 'reauth_failed' | 'reauth_unavailable' | 'migration_missing' | 'failed' | 'session' | 'network' };

/** Pede a eliminação da própria conta. A palavra-passe só vai neste pedido (HTTPS) e nunca é guardada. */
export async function deleteAccount(accessToken: string, password: string, confirm: string): Promise<DeleteOutcome> {
  let r: Response;
  try {
    r = await fetch('/api/account/delete', { method: 'POST', headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ password, confirm }) });
  } catch { return { ok: false, kind: 'network' }; }
  if (r.ok) return { ok: true };
  const b = (await r.json().catch(() => ({}))) as { error?: string; blockers?: Blocker[] };
  if (r.status === 409 && b.blockers) return { ok: false, kind: 'blocked', blockers: b.blockers };
  if (r.status === 401) return { ok: false, kind: 'session' };
  if (b.error === 'reauth_failed') return { ok: false, kind: 'reauth_failed' };
  if (b.error === 'reauth_unavailable') return { ok: false, kind: 'reauth_unavailable' };
  if (b.error === 'migration_missing') return { ok: false, kind: 'migration_missing' };
  return { ok: false, kind: 'failed' };
}
