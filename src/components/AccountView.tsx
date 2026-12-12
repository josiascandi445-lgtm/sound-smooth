import { useEffect, useState } from 'react';
import type { PlanFeatures } from '../../shared/entitlements';
import { signOut } from '../saas/auth';
import { getBillingConfig, openPortal, startCheckout, type BillingConfig } from '../saas/paddle';
import { home } from '../saas/router';
import type { Session } from '../saas/session';

interface Tx { paddle_transaction_id: string; status: string; origin: string | null; amount: string | null; currency_code: string | null; occurred_at: string }

const FEATURES: { key: keyof PlanFeatures; label: string }[] = [
  { key: 'wordEditor', label: 'Editor de sincronização palavra a palavra' },
  { key: 'typographyAdvanced', label: 'Tipografia avançada' },
  { key: 'effectsPremium', label: 'Efeitos e animações exclusivos' },
  { key: 'presets', label: 'Presets personalizados' },
  { key: 'premiumLayouts', label: 'Layouts premium (em breve)' },
];

const STATUS: Record<string, string> = {
  active: 'Ativa', trialing: 'Em período de teste', past_due: 'Pagamento em atraso', paused: 'Pausada', canceled: 'Cancelada',
};
const TX_STATUS: Record<string, string> = { completed: 'Pago', paid: 'Pago', billed: 'Faturado', past_due: 'Falhou', canceled: 'Cancelado', ready: 'Pendente', draft: 'Pendente' };

const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-PT', { day: '2-digit', month: 'long', year: 'numeric' }) : '—');
function fmtMoney(amount: string | null, cur: string | null) {
  const n = Number(amount);
  if (!amount || !cur || !Number.isFinite(n)) return '—';
  try { return (n / 100).toLocaleString('pt-PT', { style: 'currency', currency: cur }); } catch { return '—'; }
}

export function AccountView({ session, accessToken, onChanged }: { session: Session; accessToken: string; onChanged: () => void }) {
  const [txs, setTxs] = useState<Tx[] | null>(null);
  const [billing, setBilling] = useState<BillingConfig | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const vip = session.entitlements.plan === 'vip';
  const sub = session.subscription;

  useEffect(() => {
    let alive = true;
    fetch('/api/account/transactions', { headers: { authorization: `Bearer ${accessToken}` } })
      .then((r) => (r.ok ? r.json() : { transactions: [] }))
      .then((d: { transactions: Tx[] }) => alive && setTxs(d.transactions))
      .catch(() => alive && setTxs([]));
    void getBillingConfig().then((c) => alive && setBilling(c));
    return () => { alive = false; };
  }, [accessToken]);

  async function portal(intent: 'overview' | 'cancel' | 'payment') {
    setMsg(''); setBusy(intent);
    try { await openPortal(accessToken, intent); } catch { setMsg('Não foi possível abrir o portal de subscrição. Tente novamente.'); }
    setBusy('');
  }
  async function upgrade() {
    setMsg(''); setBusy('upgrade');
    try {
      await startCheckout(accessToken, 'month', () => { setMsg('Pagamento confirmado. O seu plano VIP está ativo.'); onChanged(); });
      setMsg('Conclua o pagamento na janela do checkout. O VIP ativa-se assim que o pagamento for confirmado.');
    } catch (e) {
      const c = (e as Error).message;
      setMsg(c === 'already_vip' ? 'Já tem VIP ativo.' : c === 'account_suspended' ? 'A conta está suspensa.' : 'Não foi possível iniciar o checkout.');
    }
    setBusy('');
  }

  const monthly = billing?.prices?.find((p) => p.interval === 'month');
  const price = monthly?.amount ? `${monthly.amount} ${monthly.currency_code ?? 'USD'}/mês` : null;
  const canCancel = !!sub && (sub.status === 'active' || sub.status === 'past_due') && !sub.cancelAtPeriodEnd;
  const renewLabel = sub?.cancelAtPeriodEnd ? 'Termina em' : 'Renova em';

  return (
    <div className="sv">
      <header className="sv-top">
        <button type="button" className="sv-back" onClick={home}>← Voltar ao Sound Smooth</button>
        <button type="button" className="btn" onClick={() => { void signOut().then(home); }}>Terminar sessão</button>
      </header>
      <main className="sv-page">
        <h1>Conta</h1>
        {session.status === 'suspended' && <p className="err">Esta conta está suspensa. Contacte o suporte.</p>}

        <section className="sv-sec">
          <h2>Perfil</h2>
          <dl className="sv-dl">
            <dt>Nome</dt><dd>{session.user?.name ?? '—'}</dd>
            <dt>Email</dt><dd>{session.user?.email ?? '—'}</dd>
          </dl>
        </section>

        <section className="sv-sec">
          <h2>Plano</h2>
          <dl className="sv-dl">
            <dt>Plano atual</dt><dd><span className={`sv-tag ${vip ? 'vip' : ''}`}>{vip ? 'VIP' : 'FREE'}</span>{session.vipSource === 'manual' && ' · concedido pela equipa'}</dd>
            {sub && (<>
              <dt>Subscrição</dt><dd>{STATUS[sub.status] ?? sub.status}{sub.interval === 'month' ? ' · mensal' : sub.interval === 'year' ? ' · anual' : ''}</dd>
              <dt>{renewLabel}</dt><dd>{fmtDate(sub.currentPeriodEnd)}</dd>
            </>)}
          </dl>
          {sub && (
            <div className="sv-actions">
              <button type="button" className="btn" onClick={() => void portal('overview')} disabled={!!busy}>Gerir subscrição</button>
              <button type="button" className="btn" onClick={() => void portal('payment')} disabled={!!busy}>Método de pagamento</button>
              {canCancel && <button type="button" className="btn" onClick={() => void portal('cancel')} disabled={!!busy}>Cancelar subscrição</button>}
            </div>
          )}
          {sub?.cancelAtPeriodEnd && <p className="hint">Cancelamento agendado: mantém o VIP até à data indicada.</p>}
          {sub?.status === 'past_due' && <p className="err">O último pagamento falhou. Atualize o método de pagamento para manter o VIP.</p>}
          {msg && <p className="sv-info" role="status">{msg}</p>}
        </section>

        {!vip && (
          <section className="sv-sec">
            <h2>VIP</h2>
            <ul className="sv-feat">
              {FEATURES.map((f) => (
                <li key={f.key} className={session.entitlements.features[f.key] ? '' : 'locked'}>
                  {f.label}<em>{session.entitlements.features[f.key] ? 'Incluído' : 'Só VIP'}</em>
                </li>
              ))}
            </ul>
            {billing?.enabled && price ? (
              <button type="button" className="btn primary big" onClick={() => void upgrade()} disabled={!!busy || session.status !== 'active'}>Passar a VIP · {price}</button>
            ) : (
              <p className="hint">A subscrição VIP ainda não está disponível. Volte em breve.</p>
            )}
          </section>
        )}

        <section className="sv-sec">
          <h2>Pagamentos</h2>
          {txs === null ? <p className="hint">A carregar…</p> : txs.length === 0 ? <p className="hint">Ainda não há pagamentos registados.</p> : (
            <table className="sv-table">
              <thead><tr><th>Data</th><th>Estado</th><th>Valor</th></tr></thead>
              <tbody>
                {txs.map((t) => (
                  <tr key={t.paddle_transaction_id}>
                    <td>{fmtDate(t.occurred_at)}</td>
                    <td>{TX_STATUS[t.status] ?? t.status}</td>
                    <td>{fmtMoney(t.amount, t.currency_code)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </main>
    </div>
  );
}
