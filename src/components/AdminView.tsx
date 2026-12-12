import { useCallback, useEffect, useState } from 'react';
import { home } from '../saas/router';

type Tab = 'dashboard' | 'users' | 'activity';

interface Stats {
  totalUsers: number; freeUsers: number; vipUsers: number; vipBySubscription: number; vipManual: number; suspendedUsers: number;
  subscriptions: { active: number; past_due: number; paused: number; canceled: number; other: number };
  revenue: Record<string, number>; completedPayments: number;
}
interface UserRow { id: string; email: string | null; name: string | null; status: string; createdAt: string; plan: 'free' | 'vip'; vipSource: string }
interface Detail {
  profile: { id: string; email: string | null; name: string | null; status: string; suspended_at: string | null; suspended_reason: string | null; created_at: string };
  isAdmin: boolean;
  subscriptions: { paddle_subscription_id: string; status: string; interval: string | null; current_period_end: string | null; cancel_at_period_end: boolean }[];
  grants: { id: number; reason: string; created_at: string; expires_at: string | null; revoked_at: string | null }[];
  transactions: { paddle_transaction_id: string; status: string; amount: string | null; currency_code: string | null; occurred_at: string }[];
  activity: { id: number; at: string; actor: string | null; action: string; detail: { reason?: string } | null }[];
}
interface ActivityItem { id: number; at: string; actor: string | null; action: string; target_user_id: string | null; detail: { reason?: string } | null }

const ACTION_LABEL: Record<string, string> = {
  'admin.suspend': 'Conta suspensa', 'admin.reactivate': 'Conta reativada', 'admin.grant_vip': 'VIP concedido',
  'admin.revoke_vip': 'VIP revogado', 'admin.bootstrap': 'Primeiro administrador definido',
};
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const money = (cents: number, cur: string) => { try { return (cents / 100).toLocaleString('pt-PT', { style: 'currency', currency: cur }); } catch { return `${cents / 100} ${cur}`; } };

export function AdminView({ accessToken }: { accessToken: string }) {
  const [tab, setTab] = useState<Tab>('dashboard');
  const [allowed, setAllowed] = useState<null | boolean>(null);
  const hdr = { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' };

  useEffect(() => {
    let alive = true;
    fetch('/api/admin/session', { headers: hdr })
      .then((r) => alive && setAllowed(r.ok))
      .catch(() => alive && setAllowed(false));
    return () => { alive = false; };
  }, [accessToken]); // eslint-disable-line react-hooks/exhaustive-deps

  if (allowed === null) return <div className="sv"><p className="hint sv-pad">A verificar permissões…</p></div>;
  if (!allowed) {
    return (
      <div className="sv">
        <header className="sv-top"><button type="button" className="sv-back" onClick={home}>← Voltar ao Sound Smooth</button></header>
        <main className="sv-page"><h1>Sem permissão</h1><p className="hint">Esta área é reservada à administração.</p></main>
      </div>
    );
  }

  return (
    <div className="sv sv-admin">
      <header className="sv-top">
        <button type="button" className="sv-back" onClick={home}>← Voltar ao Sound Smooth</button>
        <span className="sv-brand">Administração</span>
      </header>
      <nav className="sv-tabs" role="tablist">
        {([['dashboard', 'Painel'], ['users', 'Utilizadores'], ['activity', 'Atividade']] as [Tab, string][]).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>
        ))}
      </nav>
      <main className="sv-page wide">
        {tab === 'dashboard' && <Dashboard hdr={hdr} />}
        {tab === 'users' && <Users hdr={hdr} />}
        {tab === 'activity' && <Activity hdr={hdr} />}
      </main>
    </div>
  );
}

type Hdr = { authorization: string; 'content-type': string };

function Dashboard({ hdr }: { hdr: Hdr }) {
  const [d, setD] = useState<{ environment: string; stats: Stats; truncated: boolean } | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    fetch('/api/admin/stats', { headers: hdr }).then(async (r) => (r.ok ? setD(await r.json()) : setErr('Não foi possível carregar as estatísticas.'))).catch(() => setErr('Não foi possível carregar as estatísticas.'));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <p className="err">{err}</p>;
  if (!d) return <p className="hint">A carregar…</p>;
  const s = d.stats;
  const tiles: [string, string | number][] = [
    ['Utilizadores', s.totalUsers], ['FREE', s.freeUsers], ['VIP', s.vipUsers], ['Suspensos', s.suspendedUsers],
    ['Assinaturas ativas', s.subscriptions.active], ['Em atraso', s.subscriptions.past_due], ['Canceladas', s.subscriptions.canceled], ['Pagamentos concluídos', s.completedPayments],
  ];
  return (
    <>
      <p className="hint">Ambiente de pagamentos: <strong>{d.environment === 'live' ? 'Produção (Live)' : 'Teste (Sandbox)'}</strong>{d.truncated && ' · dados limitados às primeiras 10 000 linhas'}</p>
      <div className="sv-tiles">
        {tiles.map(([k, v]) => (<div key={k} className="sv-tile"><span>{k}</span><strong>{v}</strong></div>))}
      </div>
      <section className="sv-sec">
        <h2>Receitas registadas</h2>
        {Object.keys(s.revenue).length === 0 ? <p className="hint">Sem pagamentos registados.</p> : (
          <ul className="sv-plain">{Object.entries(s.revenue).map(([c, v]) => <li key={c}>{money(v, c)}</li>)}</ul>
        )}
        <p className="hint">Soma dos pagamentos concluídos guardados pelos webhooks (valores brutos da Paddle, antes de taxas e impostos). Não substitui o painel financeiro da Paddle.</p>
        <p className="hint">VIP: {s.vipBySubscription} por subscrição · {s.vipManual} concedidos manualmente.</p>
      </section>
    </>
  );
}

function Users({ hdr }: { hdr: Hdr }) {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<UserRow[] | null>(null);
  const [more, setMore] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/admin/users?q=${encodeURIComponent(q)}&page=${page}`, { headers: hdr });
      if (!r.ok) throw new Error();
      const d = (await r.json()) as { users: UserRow[]; hasMore: boolean };
      setRows(d.users); setMore(d.hasMore); setErr('');
    } catch { setErr('Não foi possível carregar os utilizadores.'); }
  }, [q, page]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { const t = setTimeout(() => { void load(); }, 250); return () => clearTimeout(t); }, [load]);

  return (
    <div className="sv-split">
      <div>
        <input className="sv-search" type="search" placeholder="Pesquisar por nome ou email" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
        {err && <p className="err">{err}</p>}
        {rows === null ? <p className="hint">A carregar…</p> : rows.length === 0 ? <p className="hint">Nenhum utilizador encontrado.</p> : (
          <table className="sv-table sel">
            <thead><tr><th>Nome</th><th>Email</th><th>Plano</th><th>Estado</th><th>Registo</th></tr></thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id} className={sel === u.id ? 'on' : ''} onClick={() => setSel(u.id)}>
                  <td>{u.name ?? '—'}</td><td>{u.email ?? '—'}</td>
                  <td><span className={`sv-tag ${u.plan === 'vip' ? 'vip' : ''}`}>{u.plan.toUpperCase()}</span></td>
                  <td>{u.status === 'suspended' ? <span className="sv-tag warn">Suspensa</span> : 'Ativa'}</td>
                  <td>{fmt(u.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="sv-actions">
          <button type="button" className="btn" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Anterior</button>
          <button type="button" className="btn" disabled={!more} onClick={() => setPage((p) => p + 1)}>Seguinte</button>
        </div>
      </div>
      {sel && <UserDetail id={sel} hdr={hdr} onClose={() => setSel(null)} onChanged={() => void load()} />}
    </div>
  );
}

function UserDetail({ id, hdr, onClose, onChanged }: { id: string; hdr: Hdr; onClose: () => void; onChanged: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [reason, setReason] = useState('');
  const [expires, setExpires] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setD(null);
    const r = await fetch(`/api/admin/user?id=${encodeURIComponent(id)}`, { headers: hdr });
    if (r.ok) setD((await r.json()) as Detail); else setMsg('Não foi possível carregar o utilizador.');
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);

  async function act(action: 'suspend' | 'reactivate' | 'grant_vip' | 'revoke_vip') {
    setMsg(''); setBusy(true);
    const body: Record<string, unknown> = { id, action, reason };
    if (action === 'grant_vip' && expires) body.expiresAt = new Date(`${expires}T23:59:59`).toISOString();
    try {
      const r = await fetch('/api/admin/user', { method: 'POST', headers: hdr, body: JSON.stringify(body) });
      const j = (await r.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!r.ok) setMsg(j.message ?? 'Operação recusada.');
      else { setReason(''); setExpires(''); setMsg('Operação registada.'); await load(); onChanged(); }
    } catch { setMsg('Falha de ligação.'); }
    setBusy(false);
  }

  if (!d) return <aside className="sv-detail"><p className="hint">{msg || 'A carregar…'}</p></aside>;
  const p = d.profile;
  const suspended = p.status === 'suspended';
  const hasGrant = d.grants.some((g) => !g.revoked_at && (!g.expires_at || Date.parse(g.expires_at) > Date.now()));
  return (
    <aside className="sv-detail">
      <div className="sv-detail-head">
        <div><h2>{p.name ?? 'Sem nome'}</h2><p className="hint">{p.email}</p></div>
        <button type="button" className="btn" onClick={onClose}>Fechar</button>
      </div>
      <dl className="sv-dl">
        <dt>Registo</dt><dd>{fmt(p.created_at)}</dd>
        <dt>Conta</dt><dd>{suspended ? `Suspensa em ${fmt(p.suspended_at)}${p.suspended_reason ? ` — ${p.suspended_reason}` : ''}` : 'Ativa'}{d.isAdmin && ' · administrador'}</dd>
      </dl>

      <h3>Gerir</h3>
      {d.isAdmin ? <p className="hint">Contas administrativas não são alteradas por este painel.</p> : (
        <div className="sv-form">
          <label>Motivo (obrigatório, fica registado)<input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} /></label>
          <label>VIP até (opcional)<input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} /></label>
          <div className="sv-actions">
            <button type="button" className="btn" disabled={busy || reason.trim().length < 3} onClick={() => void act('grant_vip')}>Conceder VIP</button>
            <button type="button" className="btn" disabled={busy || reason.trim().length < 3 || !hasGrant} onClick={() => void act('revoke_vip')}>Revogar VIP manual</button>
            {suspended
              ? <button type="button" className="btn primary" disabled={busy || reason.trim().length < 3} onClick={() => void act('reactivate')}>Reativar conta</button>
              : <button type="button" className="btn danger" disabled={busy || reason.trim().length < 3} onClick={() => void act('suspend')}>Suspender conta</button>}
          </div>
        </div>
      )}
      {msg && <p className="sv-info" role="status">{msg}</p>}

      <h3>Subscrições</h3>
      {d.subscriptions.length === 0 ? <p className="hint">Sem subscrições.</p> : (
        <ul className="sv-plain">{d.subscriptions.map((s) => <li key={s.paddle_subscription_id}>{s.status}{s.interval ? ` · ${s.interval === 'month' ? 'mensal' : 'anual'}` : ''} · até {fmt(s.current_period_end)}{s.cancel_at_period_end ? ' · cancelamento agendado' : ''}</li>)}</ul>
      )}
      <h3>Concessões manuais</h3>
      {d.grants.length === 0 ? <p className="hint">Nenhuma.</p> : (
        <ul className="sv-plain">{d.grants.map((g) => <li key={g.id}>{fmt(g.created_at)} — {g.reason}{g.expires_at ? ` · até ${fmt(g.expires_at)}` : ''}{g.revoked_at ? ' · revogada' : ''}</li>)}</ul>
      )}
      <h3>Pagamentos</h3>
      {d.transactions.length === 0 ? <p className="hint">Sem pagamentos.</p> : (
        <ul className="sv-plain">{d.transactions.map((t) => <li key={t.paddle_transaction_id}>{fmt(t.occurred_at)} · {t.status} · {t.amount && t.currency_code ? money(Number(t.amount), t.currency_code) : '—'}</li>)}</ul>
      )}
      <h3>Atividade</h3>
      {d.activity.length === 0 ? <p className="hint">Sem registos.</p> : (
        <ul className="sv-plain">{d.activity.map((a) => <li key={a.id}>{fmt(a.at)} · {ACTION_LABEL[a.action] ?? a.action}{a.detail?.reason ? ` — ${a.detail.reason}` : ''}</li>)}</ul>
      )}
    </aside>
  );
}

function Activity({ hdr }: { hdr: Hdr }) {
  const [items, setItems] = useState<ActivityItem[] | null>(null);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    fetch(`/api/admin/activity?page=${page}`, { headers: hdr })
      .then(async (r) => { if (!r.ok) throw new Error(); const d = (await r.json()) as { items: ActivityItem[]; hasMore: boolean }; setItems(d.items); setMore(d.hasMore); })
      .catch(() => setErr('Não foi possível carregar a atividade.'));
  }, [page]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <p className="err">{err}</p>;
  if (!items) return <p className="hint">A carregar…</p>;
  return (
    <>
      {items.length === 0 ? <p className="hint">Sem atividade administrativa registada.</p> : (
        <table className="sv-table">
          <thead><tr><th>Quando</th><th>Operação</th><th>Motivo</th><th>Utilizador afetado</th></tr></thead>
          <tbody>{items.map((a) => (
            <tr key={a.id}><td>{fmt(a.at)}</td><td>{ACTION_LABEL[a.action] ?? a.action}</td><td>{a.detail?.reason ?? '—'}</td><td className="mono">{a.target_user_id?.slice(0, 8) ?? '—'}</td></tr>
          ))}</tbody>
        </table>
      )}
      <div className="sv-actions">
        <button type="button" className="btn" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Anterior</button>
        <button type="button" className="btn" disabled={!more} onClick={() => setPage((p) => p + 1)}>Seguinte</button>
      </div>
    </>
  );
}
