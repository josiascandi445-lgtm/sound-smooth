import type { Env } from './env';

/** Cliente mínimo sobre a API REST do Supabase (PostgREST + GoTrue). Sem SDK, sem dependências. */
export class Supabase {
  constructor(private env: Env, private fetchFn: typeof fetch = fetch) {}

  private base() { return this.env.SUPABASE_URL!.replace(/\/$/, ''); }
  private svc(extra: Record<string, string> = {}) {
    const k = this.env.SUPABASE_SERVICE_ROLE_KEY!;
    return { apikey: k, authorization: `Bearer ${k}`, 'content-type': 'application/json', ...extra };
  }

  /** Valida o JWT do utilizador junto do Supabase Auth (não confia no conteúdo do token). */
  async getUser(accessToken: string): Promise<{ id: string; email: string | null; emailConfirmed: boolean } | null> {
    const r = await this.fetchFn(`${this.base()}/auth/v1/user`, { headers: { apikey: this.env.SUPABASE_ANON_KEY!, authorization: `Bearer ${accessToken}` } });
    if (!r.ok) return null;
    const u = (await r.json()) as { id?: string; email?: string; email_confirmed_at?: string | null; confirmed_at?: string | null };
    if (!u.id) return null;
    return { id: u.id, email: u.email ?? null, emailConfirmed: !!(u.email_confirmed_at || u.confirmed_at) };
  }

  /** SELECT. `query` é a query string do PostgREST, já com valores codificados. */
  async select<T>(table: string, query: string): Promise<T[]> {
    const r = await this.fetchFn(`${this.base()}/rest/v1/${table}?${query}`, { headers: this.svc() });
    if (!r.ok) throw new Error(`supabase_select_${table}_${r.status}`);
    return (await r.json()) as T[];
  }

  /** INSERT/UPSERT. onConflict = coluna(s) únicas; sem onConflict faz insert simples. */
  async upsert(table: string, row: Record<string, unknown>, onConflict?: string): Promise<void> {
    const q = onConflict ? `?on_conflict=${encodeURIComponent(onConflict)}` : '';
    const prefer = onConflict ? 'resolution=merge-duplicates,return=minimal' : 'return=minimal';
    const r = await this.fetchFn(`${this.base()}/rest/v1/${table}${q}`, { method: 'POST', headers: this.svc({ prefer }), body: JSON.stringify(row) });
    if (!r.ok) throw new Error(`supabase_upsert_${table}_${r.status}`);
  }

  /** Insert que devolve false se a chave já existir (conflito 409), usado para idempotência atómica. */
  async insertIfAbsent(table: string, row: Record<string, unknown>): Promise<boolean> {
    const r = await this.fetchFn(`${this.base()}/rest/v1/${table}`, { method: 'POST', headers: this.svc({ prefer: 'return=minimal' }), body: JSON.stringify(row) });
    if (r.status === 409) return false;
    if (!r.ok) throw new Error(`supabase_insert_${table}_${r.status}`);
    return true;
  }

  async update(table: string, query: string, patch: Record<string, unknown>): Promise<void> {
    const r = await this.fetchFn(`${this.base()}/rest/v1/${table}?${query}`, { method: 'PATCH', headers: this.svc({ prefer: 'return=minimal' }), body: JSON.stringify(patch) });
    if (!r.ok) throw new Error(`supabase_update_${table}_${r.status}`);
  }
}

export const eq = (v: string) => `eq.${encodeURIComponent(v)}`;
