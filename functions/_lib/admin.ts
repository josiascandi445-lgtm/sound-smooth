import { canAccessAdmin, shouldBootstrapAdmin } from '../../shared/accounts';
import { authenticate } from './account';
import { json, type Env } from './env';
import { Supabase, eq } from './supabase';

export interface AdminCtx { db: Supabase; actorId: string; actorEmail: string | null }

/** Regista uma operação administrativa (quem, o quê, a quem). Falha do registo nunca é silenciada: lança. */
export async function audit(db: Supabase, actor: string | null, action: string, target: string | null, detail: Record<string, unknown> = {}): Promise<void> {
  await db.upsert('audit_log', { actor, action, target_user_id: target, detail });
}

/**
 * Guarda de TODAS as rotas /api/admin/*: valida o token no Supabase e lê o papel na base de dados.
 * Nunca confia em nada vindo do frontend. Devolve a Response de erro (401/403) ou o contexto do admin.
 * Também aplica o bootstrap do primeiro admin (ver shouldBootstrapAdmin).
 */
export async function requireAdmin(req: Request, env: Env): Promise<AdminCtx | Response> {
  const db = new Supabase(env);
  const user = await authenticate(req, env, db);
  if (!user) return json({ error: 'auth_required' }, 401);
  const prof = await db.select<{ status: string }>('profiles', `id=${eq(user.id)}&select=status`).catch(() => []);
  if (prof[0]?.status === 'suspended') return json({ error: 'forbidden' }, 403);

  let role = (await db.select<{ role: string }>('admin_roles', `user_id=${eq(user.id)}&select=role`).catch(() => []))[0]?.role ?? null;
  if (!role && env.ADMIN_BOOTSTRAP_EMAIL) {
    const adminCount = await db.count('admin_roles', 'role=eq.admin').catch(() => 1);
    if (shouldBootstrapAdmin({ email: user.email, emailConfirmed: user.emailConfirmed, bootstrapEmail: env.ADMIN_BOOTSTRAP_EMAIL, adminCount })) {
      await db.upsert('admin_roles', { user_id: user.id, role: 'admin' }, 'user_id');
      await audit(db, user.id, 'admin.bootstrap', user.id, { via: 'ADMIN_BOOTSTRAP_EMAIL' });
      role = 'admin';
    }
  }
  if (!canAccessAdmin(role)) return json({ error: 'forbidden' }, 403);
  return { db, actorId: user.id, actorEmail: user.email };
}
