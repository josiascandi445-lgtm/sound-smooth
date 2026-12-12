import type { Env } from './env';

/** Cliente mínimo sobre a API REST do Supabase (PostgREST + GoTrue). Sem SDK, sem dependências. */
export class Supabase {
  constructor(private env: Env, private fetchFn: typeof fetch = fetch) {}

  private base() { return this.env.SUPABASE_URL!.replace(/\/$/, ''); }
  /**
   * Chaves novas (sb_secret_…) não são JWT: vão só em `apikey`. As chaves antigas (service_role, JWT) mantêm
   * também o Authorization. Funciona com os dois formatos.
   */
  private svc(extra: Record<string, string> = {}) {
    const k = this.env.SUPABASE_SERVICE_ROLE_KEY!;
    return { apikey: k, ...(k.startsWith('sb_') ? {} : { authorization: `Bearer ${k}` }), 'content-type': 'application/json', ...extra };
  }

  /** Valida o JWT do utilizador junto do Supabase Auth (não confia no conteúdo do token). */
  async getUser(accessToken: string): Promise<{ id: string; email: string | null; name: string | null; emailConfirmed: boolean } | null> {
    const r = await this.fetchFn(`${this.base()}/auth/v1/user`, { headers: { apikey: this.env.SUPABASE_ANON_KEY!, authorization: `Bearer ${accessToken}` } });
    if (!r.ok) return null;
    const u = (await r.json()) as { id?: string; email?: string; user_metadata?: { name?: string }; email_confirmed_at?: string | null; confirmed_at?: string | null };
    if (!u.id) return null;
    return { id: u.id, email: u.email ?? null, name: typeof u.user_metadata?.name === 'string' ? u.user_metadata.name : null, emailConfirmed: !!(u.email_confirmed_at || u.confirmed_at) };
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

  /** DELETE com filtro obrigatório (nunca apaga a tabela inteira). */
  async remove(table: string, query: string): Promise<void> {
    if (!query) throw new Error('supabase_delete_needs_filter');
    const r = await this.fetchFn(`${this.base()}/rest/v1/${table}?${query}`, { method: 'DELETE', headers: this.svc({ prefer: 'return=minimal' }) });
    if (!r.ok) throw new Error(`supabase_delete_${table}_${r.status}`);
  }

  /** Contagem exata de linhas (cabeçalho content-range). */
  async count(table: string, query = ''): Promise<number> {
    const r = await this.fetchFn(`${this.base()}/rest/v1/${table}?${query}${query ? '&' : ''}select=*`, { method: 'HEAD', headers: this.svc({ prefer: 'count=exact' }) });
    if (!r.ok) throw new Error(`supabase_count_${table}_${r.status}`);
    const m = /\/(\d+)$/.exec(r.headers.get('content-range') ?? '');
    return m ? Number(m[1]) : 0;
  }

  /** Bloqueia/desbloqueia o início de sessão no Supabase Auth (suspensão real, além do estado no perfil). */
  async setBanned(userId: string, banned: boolean): Promise<void> {
    const r = await this.fetchFn(`${this.base()}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PUT', headers: this.svc(), body: JSON.stringify({ ban_duration: banned ? '876000h' : 'none' }),
    });
    if (!r.ok) throw new Error(`supabase_ban_${r.status}`);
  }

  async update(table: string, query: string, patch: Record<string, unknown>): Promise<void> {
    const r = await this.fetchFn(`${this.base()}/rest/v1/${table}?${query}`, { method: 'PATCH', headers: this.svc({ prefer: 'return=minimal' }), body: JSON.stringify(patch) });
    if (!r.ok) throw new Error(`supabase_update_${table}_${r.status}`);
  }
}

export const eq = (v: string) => `eq.${encodeURIComponent(v)}`;
