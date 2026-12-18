import { useEffect, useState, type ReactNode } from 'react';
import { FEATURE_CATALOG } from '../../shared/features';
import { validateName } from '../../shared/accounts';
import { signOut } from '../saas/auth';
import { blockerMessage } from '../../shared/accountDeletion';
import { deleteAccount, getDeletionStatus, type DeletionStatus } from '../saas/deletion';
import { setFlash } from '../saas/flash';
import { CheckoutNotice } from './SiteFooter';
import { explainBillingError, getBillingConfig, openPortal, startCheckout, type BillingConfig } from '../saas/paddle';
import { home, type Route } from '../saas/router';
import { clearUnlockIntent, FEATURE_LABEL, readUnlockIntent } from '../saas/unlockIntent';
import type { Session } from '../saas/session';
import { NIAlert, NIArrow, NICard, NICheck, NIClock, NICrown, NIGear, NIOut } from './NavIcons';
import { Avatar, StyleControls, type EditorState } from './Shell';

interface Tx { paddle_transaction_id: string; status: string; origin: string | null; amount: string | null; currency_code: string | null; occurred_at: string }
type Identity = { name: string | null; email: string | null } | null;

const STATUS: Record<string, string> = { active: 'Ativa', trialing: 'Em período de teste', past_due: 'Pagamento em atraso', paused: 'Pausada', canceled: 'Cancelada' };
const TX_STATUS: Record<string, { t: string; k: 'ok' | 'warn' | 'mut' }> = {
  completed: { t: 'Pago', k: 'ok' }, paid: { t: 'Pago', k: 'ok' }, billed: { t: 'Faturado', k: 'ok' },
  past_due: { t: 'Falhou', k: 'warn' }, canceled: { t: 'Cancelado', k: 'mut' }, ready: { t: 'Pendente', k: 'mut' }, draft: { t: 'Pendente', k: 'mut' },
};
const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-PT', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
function fmtMoney(amount: string | null, cur: string | null) {
  const n = Number(amount);
  if (!amount || !cur || !Number.isFinite(n)) return '—';
  try { return (n / 100).toLocaleString('pt-PT', { style: 'currency', currency: cur }); } catch { return '—'; }
}
const priceLabel = (amount: string | null | undefined, cur: string | null | undefined) => {
  const n = Number(amount);
  if (!amount || !Number.isFinite(n)) return null;
  try { return n.toLocaleString('pt-PT', { style: 'currency', currency: cur ?? 'USD' }); } catch { return `${amount} ${cur ?? 'USD'}`; }
};

/** traduz o código técnico de /api/me para uma causa percetível (sem expor segredos) */
function explain(code: string | null): string {
  if (!code) return 'Não foi possível confirmar a sessão com o servidor.';
  if (code === 'sem_rede') return 'Sem ligação ao servidor do Sound Smooth (rede ou servidor indisponível).';
  if (code.startsWith('auth_unreachable')) return 'O servidor do Sound Smooth não conseguiu contactar o serviço de autenticação (Supabase).';
  if (code === 'server_api_key_rejected') return 'Configuração do servidor: a chave do Supabase foi recusada.';
  if (code.startsWith('auth_http_')) return 'O serviço de autenticação (Supabase) está indisponível ou limitou os pedidos. Tente novamente dentro de instantes.';
  if (code.startsWith('token_recusado')) return 'O servidor recusou a sessão acabada de criar.';
  if (code === 'email_not_confirmed') return 'O email desta conta ainda não foi confirmado.';
  if (code === 'refresh_indisponivel') return 'Não foi possível renovar a sessão agora.';
  if (code.startsWith('http_')) return 'O servidor do Sound Smooth respondeu com um erro interno.';
  return 'Não foi possível confirmar a sessão com o servidor.';
}

const TABS: { route: Route; label: string }[] = [
  { route: '/conta', label: 'Visão geral' }, { route: '/conta/plano', label: 'Plano' },
  { route: '/conta/pagamentos', label: 'Pagamentos' }, { route: '/conta/definicoes', label: 'Definições' },
  { route: '/conta/seguranca', label: 'Segurança e privacidade' },
];

interface Props {
  route: Route; session: Session; identity: Identity; accessToken: string; onChanged: () => void; ed: EditorState; onGo: (r: Route) => void;
}

export function AccountView({ route, session, identity, accessToken, onChanged, ed, onGo }: Props) {
  const [txs, setTxs] = useState<Tx[] | null>(null);
  const [txError, setTxError] = useState(false);
  const [billing, setBilling] = useState<BillingConfig | null>(null);

  useEffect(() => {
    let alive = true;
    setTxError(false);
    fetch('/api/account/transactions', { headers: { authorization: `Bearer ${accessToken}` } })
      .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then((d: { transactions: Tx[] }) => alive && setTxs(d.transactions))
      .catch(() => { if (alive) { setTxs([]); setTxError(true); } });
    void getBillingConfig().then((c) => alive && setBilling(c));
    return () => { alive = false; };
  }, [accessToken, session.state]);

  const loading = session.state === 'loading';
  const incomplete = !!identity && !identity.name;

  return (
    <div className="pg">
      <nav className="tabs" aria-label="Secções da conta">
        {TABS.map((t) => (
          <button key={t.route} type="button" className={route === t.route ? 'on' : ''} aria-current={route === t.route ? 'page' : undefined} onClick={() => onGo(t.route)}>{t.label}</button>
        ))}
      </nav>

      {loading && <Banner kind="info" icon={<NIClock />}>A carregar os dados da conta…</Banner>}
      {session.state === 'error' && (
        <Banner kind="err" icon={<NIAlert />} action={<button type="button" className="btn small" onClick={onChanged}>Tentar novamente</button>}>
          {explain(session.errorCode)} A sua sessão foi mantida e os dados abaixo podem estar incompletos.{session.errorCode ? ` (código: ${session.errorCode})` : ''}
        </Banner>
      )}
      {session.state === 'degraded' && (
        <Banner kind="warn" icon={<NIAlert />} action={<button type="button" className="btn small" onClick={onChanged}>Tentar novamente</button>}>
          A base de dados não respondeu a tudo. Mostramos os dados da sessão; o plano pode não estar atualizado.
        </Banner>
      )}
      {session.state === 'expired' && (
        <Banner kind="warn" icon={<NIAlert />} action={<button type="button" className="btn small primary" onClick={() => onGo('/entrar')}>Iniciar sessão</button>}>
          A sua sessão expirou.
        </Banner>
      )}
      {incomplete && !loading && route !== '/conta/definicoes' && (
        <Banner kind="info" icon={<NIAlert />} action={<button type="button" className="btn small" onClick={() => onGo('/conta/definicoes')}>Completar perfil</button>}>
          Perfil incompleto: falta o seu nome.
        </Banner>
      )}
      {session.status === 'suspended' && <Banner kind="err" icon={<NIAlert />}>Esta conta está suspensa. Contacte o suporte.</Banner>}

      {route === '/conta' && <Overview session={session} identity={identity} txs={txs} loading={loading} onGo={onGo} />}
      {route === '/conta/plano' && <PlanSection session={session} billing={billing} accessToken={accessToken} onChanged={onChanged} />}
      {route === '/conta/pagamentos' && <Payments session={session} txs={txs} txError={txError} accessToken={accessToken} />}
      {route === '/conta/seguranca' && <SecuritySection accessToken={accessToken} onGo={onGo} />}
      {route === '/conta/definicoes' && <Settings identity={identity} accessToken={accessToken} onChanged={onChanged} ed={ed} />}
    </div>
  );
}

function Banner({ kind, icon, children, action }: { kind: 'info' | 'warn' | 'err'; icon: ReactNode; children: ReactNode; action?: ReactNode }) {
  return <div className={`banner ${kind}`} role={kind === 'err' ? 'alert' : 'status'}><span className="banner-ic">{icon}</span><p>{children}</p>{action}</div>;
}

function Overview({ session, identity, txs, loading, onGo }: { session: Session; identity: Identity; txs: Tx[] | null; loading: boolean; onGo: (r: Route) => void }) {
  const vip = session.entitlements.plan === 'vip';
  const [intent] = useState(readUnlockIntent);
  useEffect(() => { if (vip) clearUnlockIntent(); }, [vip]);
  const sub = session.subscription;
  const first = identity?.name?.split(' ')[0] ?? null;
  const paid = txs?.filter((t) => t.status === 'completed' || t.status === 'paid') ?? [];
  const last = paid[0];
  return (
    <>
      <section className="hero">
        <Avatar name={identity?.name} email={identity?.email} size={64} />
        <div className="hero-tx">
          <h1>{loading && !identity ? 'A carregar…' : first ? `Olá, ${first}` : 'Olá'}</h1>
          <p>{identity?.email ?? '—'}</p>
          <div className="tags">
            <span className={`tag ${vip ? 'vip' : ''}`}>{vip ? 'VIP' : 'FREE'}</span>
            <span className={`tag ${session.status === 'suspended' ? 'warn' : 'ok'}`}>{session.status === 'suspended' ? 'Conta suspensa' : 'Conta ativa'}</span>
          </div>
        </div>
      </section>

      <div className="rows">
        <button type="button" className="row-i" onClick={() => onGo('/conta/plano')}>
          <span className="row-ic"><NICrown /></span>
          <span className="row-tx"><b>Plano</b><small>{vip ? (session.vipSource === 'manual' ? 'VIP concedido pela equipa' : 'VIP Mensal · todos os recursos VIP') : 'FREE · veja o que o VIP acrescenta'}</small></span>
          <NIArrow />
        </button>
        <button type="button" className="row-i" onClick={() => onGo('/conta/plano')}>
          <span className="row-ic"><NIClock /></span>
          <span className="row-tx"><b>Subscrição</b><small>{sub ? `${STATUS[sub.status] ?? sub.status} · ${sub.cancelAtPeriodEnd ? 'termina em' : 'renova em'} ${fmtDate(sub.currentPeriodEnd)}` : 'Sem subscrição ativa'}</small></span>
          <NIArrow />
        </button>
        <button type="button" className="row-i" onClick={() => onGo('/conta/pagamentos')}>
          <span className="row-ic"><NICard /></span>
          <span className="row-tx"><b>Pagamentos</b><small>{txs === null ? 'A carregar…' : last ? `Último: ${fmtMoney(last.amount, last.currency_code)} em ${fmtDate(last.occurred_at)}` : 'Sem pagamentos registados'}</small></span>
          <NIArrow />
        </button>
        <button type="button" className="row-i" onClick={() => onGo('/conta/definicoes')}>
          <span className="row-ic"><NIGear /></span>
          <span className="row-tx"><b>Definições</b><small>Nome, preferências do editor e sessão</small></span>
          <NIArrow />
        </button>
      </div>

      <section className="strip">
        <div><b>Continuar a editar</b><p className="mut">A sua música continua a tocar enquanto navega.</p></div>
        <button type="button" className="btn primary" onClick={home}>Abrir o editor</button>
      </section>
    </>
  );
}

function PlanSection({ session, billing, accessToken, onChanged }: { session: Session; billing: BillingConfig | null; accessToken: string; onChanged: () => void }) {
  const [msg, setMsg] = useState<{ k: 'ok' | 'err' | 'info'; t: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const vip = session.entitlements.plan === 'vip';
  const [intent] = useState(readUnlockIntent);
  useEffect(() => { if (vip) clearUnlockIntent(); }, [vip]);
  const sub = session.subscription;
  const monthly = billing?.prices?.find((p) => p.interval === 'month');
  const price = priceLabel(monthly?.amount, monthly?.currency_code);
  const canBuy = !!billing?.enabled && !!price && session.status === 'active';

  async function upgrade() {
    setMsg(null); setBusy(true);
    try {
      await startCheckout(accessToken, 'month', () => { setMsg({ k: 'ok', t: 'Pagamento confirmado. O plano VIP está ativo.' }); onChanged(); });
      setMsg({ k: 'info', t: 'Conclua o pagamento na janela do checkout. O VIP ativa-se quando o pagamento for confirmado pelo servidor.' });
    } catch (e) {
      setMsg({ k: 'err', t: explainBillingError(e, 'checkout') });
    }
    setBusy(false);
  }
  async function portal(intent: 'overview' | 'cancel') {
    setMsg(null); setBusy(true);
    try { await openPortal(accessToken, intent); } catch (e) { setMsg({ k: 'err', t: explainBillingError(e, 'portal') }); }
    setBusy(false);
  }

  const list = (plan: 'free' | 'vip') => FEATURE_CATALOG.filter((f) => f.plan === plan);
  return (
    <>
      <h1 className="h1">Plano e subscrição</h1>
      {sub && (
        <section className="card wide">
          <h2>A sua subscrição</h2>
          <dl className="kv">
            <dt>Estado</dt><dd>{STATUS[sub.status] ?? sub.status}</dd>
            <dt>Ciclo</dt><dd>{sub.interval === 'month' ? 'Mensal' : sub.interval === 'year' ? 'Anual' : '—'}</dd>
            <dt>{sub.cancelAtPeriodEnd ? 'Termina em' : 'Renova em'}</dt><dd>{fmtDate(sub.currentPeriodEnd)}</dd>
          </dl>
          {sub.cancelAtPeriodEnd && <p className="mut">Cancelamento agendado: mantém o VIP até à data indicada.</p>}
          {sub.status === 'past_due' && <p className="warn-t">O último pagamento falhou. Atualize o método de pagamento no portal para manter o VIP.</p>}
          <div className="acts">
            <button type="button" className="btn" disabled={busy} onClick={() => void portal('overview')}>Gerir subscrição</button>
            {(sub.status === 'active' || sub.status === 'past_due') && !sub.cancelAtPeriodEnd && <button type="button" className="btn" disabled={busy} onClick={() => void portal('cancel')}>Cancelar subscrição</button>}
          </div>
        </section>
      )}
      {msg && <p className={`note ${msg.k}`} role="status">{msg.t}</p>}
      {intent && (
        <p className={`note ${vip ? 'ok' : 'info'}`} role="status">
          {vip
            ? `${FEATURE_LABEL[intent]} está desbloqueado. Volte ao Studio: o efeito já fica aplicado às suas músicas.`
            : `${FEATURE_LABEL[intent]} é exclusivo do plano VIP. Ative o VIP abaixo para o usar nas suas músicas e exportar em MP4.`}
        </p>
      )}

      <div className="plans">
        <section className={`plan ${!vip ? 'cur' : ''}`}>
          <header><h2>FREE</h2>{!vip && <span className="tag">Plano atual</span>}</header>
          <p className="price"><strong>$0</strong></p>
          <ul>{list('free').map((f) => <li key={f.id}><NICheck />{f.label}</li>)}</ul>
        </section>
        <section className={`plan vipc ${vip ? 'cur' : ''}`}>
          <header><h2>VIP Mensal</h2>{vip && <span className="tag vip">Plano atual</span>}</header>
          <p className="price"><strong>{price ?? '—'}</strong>{price && <span>/mês</span>}</p>
          <ul>
            <li className="inc"><NICheck />Tudo do plano FREE</li>
            {list('vip').map((f) => (
              <li key={f.id} className={f.status === 'soon' ? 'soon' : ''}>
                {f.status === 'available' ? <NICheck /> : <NIClock />}{f.label}
                {f.status === 'soon' && <em>Em breve</em>}
              </li>
            ))}
          </ul>
          {!vip && canBuy && <CheckoutNotice price={price} />}
          {!vip && (canBuy
            ? <button type="button" className="btn primary wide" disabled={busy} onClick={() => void upgrade()}>Passar a VIP · {price}/mês</button>
            : <p className="mut">A subscrição VIP ainda não está disponível. Volte em breve.</p>)}
        </section>
      </div>
      {FEATURE_CATALOG.some((f) => f.status === 'soon') && <p className="mut small-t">As funcionalidades marcadas “Em breve” ainda não estão disponíveis e serão adicionadas ao VIP quando forem lançadas.</p>}
    </>
  );
}

function Payments({ session, txs, txError, accessToken }: { session: Session; txs: Tx[] | null; txError: boolean; accessToken: string }) {
  const [err, setErr] = useState('');
  const hasSub = !!session.subscription;
  async function portal(intent: 'overview' | 'payment') {
    setErr('');
    try { await openPortal(accessToken, intent); } catch (e) { setErr(explainBillingError(e, 'portal')); }
  }
  return (
    <>
      <div className="head-row">
        <h1 className="h1">Pagamentos</h1>
        {hasSub && (
          <div className="acts">
            <button type="button" className="btn" onClick={() => void portal('overview')}>Portal de subscrição</button>
            <button type="button" className="btn" onClick={() => void portal('payment')}>Método de pagamento</button>
          </div>
        )}
      </div>
      {err && <p className="note err" role="alert">{err}</p>}
      {txs === null ? <p className="mut">A carregar…</p> : txError ? <p className="note err" role="alert">Não foi possível carregar o histórico de pagamentos.</p> : txs.length === 0 ? (
        <section className="empty"><b>Ainda não há pagamentos</b><p className="mut">Quando subscrever o VIP, as transações aparecem aqui.</p></section>
      ) : (
        <div className="tbl" role="table" aria-label="Histórico de pagamentos">
          <div className="tr th" role="row"><span role="columnheader">Data</span><span role="columnheader">Valor</span><span role="columnheader">Estado</span><span role="columnheader">Transação</span></div>
          {txs.map((t) => {
            const st = TX_STATUS[t.status] ?? { t: t.status, k: 'mut' as const };
            return (
              <div className="tr" role="row" key={t.paddle_transaction_id}>
                <span role="cell" data-l="Data">{fmtDate(t.occurred_at)}</span>
                <span role="cell" data-l="Valor">{fmtMoney(t.amount, t.currency_code)}</span>
                <span role="cell" data-l="Estado"><span className={`tag ${st.k}`}>{st.t}</span></span>
                <span role="cell" data-l="Transação" className="mono">{t.paddle_transaction_id}</span>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

function Settings({ identity, accessToken, onChanged, ed }: { identity: Identity; accessToken: string; onChanged: () => void; ed: EditorState }) {
  const [name, setName] = useState(identity?.name ?? '');
  const [msg, setMsg] = useState<{ k: 'ok' | 'err'; t: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setName(identity?.name ?? ''); }, [identity?.name]);

  async function save() {
    const v = validateName(name);
    if (!v.ok) return setMsg({ k: 'err', t: v.error });
    setBusy(true); setMsg(null);
    try {
      const r = await fetch('/api/account/profile', { method: 'PATCH', headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ name: v.value }) });
      if (!r.ok) throw new Error();
      setMsg({ k: 'ok', t: 'Nome atualizado.' });
      onChanged();
    } catch { setMsg({ k: 'err', t: 'Não foi possível guardar o nome. Tente novamente.' }); }
    setBusy(false);
  }
  return (
    <>
      <h1 className="h1">Definições</h1>
      <section className="card wide">
        <h2>Informações da conta</h2>
        <form className="form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <label>Nome<input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" /></label>
          <label>Email<input value={identity?.email ?? ''} readOnly aria-readonly="true" /></label>
          {msg && <p className={`note ${msg.k}`} role="status">{msg.t}</p>}
          <div className="acts"><button type="submit" className="btn primary" disabled={busy || name.trim() === (identity?.name ?? '')}>Guardar nome</button></div>
        </form>
      </section>
      <section className="card wide">
        <h2>Preferências do editor</h2>
        <StyleControls ed={ed} />
        <p className="mut small-t">Guardadas automaticamente na sua conta e aplicadas sempre que inicia sessão. As opções disponíveis dependem do seu plano.</p>
        <div className="acts"><button type="button" className="btn" onClick={home}>Abrir o editor</button></div>
      </section>
      <section className="card wide">
        <h2>Sessão</h2>
        <p className="mut">Termina a sessão neste dispositivo. A música e o projeto atuais não são afetados.</p>
        <div className="acts"><button type="button" className="btn" onClick={() => { void signOut().then(home); }}><NIOut /> Terminar sessão</button></div>
      </section>
    </>
  );
}

function SecuritySection({ accessToken, onGo }: { accessToken: string; onGo: (r: Route) => void }) {
  const [st, setSt] = useState<DeletionStatus | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [pw, setPw] = useState('');
  const [word, setWord] = useState('');
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ k: 'ok' | 'err'; t: string } | null>(null);

  function load() {
    setLoadErr(false); setSt(null);
    getDeletionStatus(accessToken).then(setSt).catch(() => setLoadErr(true));
  }
  useEffect(load, [accessToken]); // eslint-disable-line react-hooks/exhaustive-deps

  async function portal(intent: 'overview' | 'cancel') {
    setMsg(null);
    try { await openPortal(accessToken, intent); } catch (e) { setMsg({ k: 'err', t: explainBillingError(e, 'portal') }); }
  }

  async function submit() {
    setMsg(null); setBusy(true);
    const r = await deleteAccount(accessToken, pw, word);
    if (r.ok) {
      setFlash('A sua conta foi eliminada. Os dados guardados apenas neste dispositivo (histórico e presets locais) mantêm-se até os apagar no navegador.');
      void signOut().then(() => onGo('/entrar'));
      return;
    }
    setBusy(false);
    if (r.kind === 'blocked') { setMsg({ k: 'err', t: 'A conta não pode ser eliminada agora. Veja o motivo acima.' }); load(); return; }
    setPw('');
    setMsg({ k: 'err', t: ({
      reauth_failed: 'Palavra-passe incorreta. Nada foi eliminado.',
      reauth_unavailable: 'Não foi possível confirmar a palavra-passe agora. Nada foi eliminado. Tente novamente dentro de instantes.',
      migration_missing: 'A eliminação ainda não está disponível neste servidor. Nada foi eliminado. Contacte o suporte.',
      session: 'A sessão terminou. Inicie sessão e tente de novo.',
      network: 'Sem ligação ao servidor. Nada foi eliminado.',
      failed: 'Não foi possível concluir a eliminação. Se a conta ainda existir, pode tentar de novo.',
    } as const)[r.kind] });
  }

  const sched = st?.blockers.find((b) => b.code === 'subscription_cancel_scheduled');
  const open = st?.blockers.some((b) => b.code === 'subscription_open');
  const fmt = (iso: string) => fmtDate(iso);
  const ready = !!st?.canDelete && pw.length > 0 && word.trim() === 'ELIMINAR' && ack && !busy;

  return (
    <>
      <h1 className="h1">Segurança e privacidade</h1>
      <section className="card wide">
        <h2>Eliminar conta</h2>
        <p className="mut">A eliminação é <b>definitiva</b> e não pode ser desfeita.</p>
        <p><b>É eliminado:</b> a conta de acesso, o nome e o e-mail, as preferências, a subscrição e a ligação ao cliente na Paddle.</p>
        <p><b>Permanece, sem ligação à conta:</b> os registos de pagamento exigidos para faturação e contabilidade, e os registos de segurança, reduzidos ao mínimo e sem dados pessoais. Detalhes na <a href="/privacidade" target="_blank" rel="noopener">Política de Privacidade</a>.</p>

        {st === null && !loadErr && <p className="mut">A verificar a subscrição…</p>}
        {loadErr && <p className="note err" role="alert">Não foi possível verificar o estado da conta. <button type="button" className="btn small" onClick={load}>Tentar novamente</button></p>}

        {st && st.blockers.length > 0 && (
          <div className="del-block" role="status">
            <b>Ainda não é possível eliminar a conta</b>
            <ul>{st.blockers.map((b) => <li key={b.code}>{blockerMessage(b, fmt)}</li>)}</ul>
            <div className="acts">
              {open && <button type="button" className="btn primary" onClick={() => void portal('cancel')}>Cancelar na Paddle</button>}
              {(sched || open) && <button type="button" className="btn" onClick={() => void portal('overview')}>Gerir subscrição</button>}
              <button type="button" className="btn" onClick={load}>Verificar novamente</button>
            </div>
            {open && <p className="mut small-t">Depois de cancelar, a subscrição pode continuar ativa até ao fim do período já pago. A eliminação fica disponível quando a Paddle a der como terminada.</p>}
          </div>
        )}

        {st?.canDelete && (
          <form className="form" onSubmit={(e) => { e.preventDefault(); if (ready) void submit(); }} autoComplete="off">
            <label>Palavra-passe (para confirmar a sua identidade)<input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" maxLength={256} /></label>
            <label>Escreva ELIMINAR para confirmar<input value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} /></label>
            <label className="chk"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /> Compreendo que a conta e os dados associados serão eliminados de forma permanente.</label>
            <div className="acts"><button type="submit" className="btn danger" disabled={!ready}>{busy ? 'A eliminar…' : 'Eliminar conta definitivamente'}</button></div>
          </form>
        )}
        {msg && <p className={`note ${msg.k}`} role="alert">{msg.t}</p>}
      </section>
    </>
  );
}
