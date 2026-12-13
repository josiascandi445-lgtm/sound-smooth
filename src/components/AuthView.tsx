import { useState, type FormEvent } from 'react';
import { validateEmail, validateName, validatePassword } from '../../shared/accounts';
import { AuthError, recoverPassword, resendConfirmation, signIn, signUp, updatePassword } from '../saas/auth';
import { go, home } from '../saas/router';
import { NIBack, NICheck } from './NavIcons';

type Mode = 'login' | 'register' | 'forgot' | 'reset' | 'confirm';

interface Props {
  mode?: Exclude<Mode, 'confirm'>;
  /** rota para onde ir depois de entrar */
  next?: '/conta' | '/admin' | '';
  enabled: boolean;
  notice?: string | null;
}

const COPY: Record<Mode, { title: string; lead: string; cta: string }> = {
  login: { title: 'Bem-vindo de volta', lead: 'Entre para guardar as suas preferências e aceder ao plano VIP.', cta: 'Entrar' },
  register: { title: 'Criar conta', lead: 'Grátis. Sem cartão. Pode usar o editor com ou sem conta.', cta: 'Criar conta' },
  forgot: { title: 'Recuperar palavra-passe', lead: 'Indique o email da conta e enviamos-lhe um link para definir uma nova.', cta: 'Enviar link' },
  reset: { title: 'Nova palavra-passe', lead: 'Escolha uma palavra-passe nova com pelo menos 8 caracteres.', cta: 'Guardar' },
  confirm: { title: 'Confirme o seu email', lead: '', cta: '' },
};

export function AuthView({ mode: initial = 'login', next = '/conta', enabled, notice }: Props) {
  const [mode, setMode] = useState<Mode>(initial);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState(notice ?? '');

  const switchTo = (m: Mode) => { setMode(m); setError(''); setInfo(''); };
  const pw = password.length;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(''); setInfo('');
    if (mode !== 'reset' && !validateEmail(email)) return setError('Indique um email válido.');
    if (mode === 'register') {
      const n = validateName(name);
      if (!n.ok) return setError(n.error);
    }
    if (mode === 'register' || mode === 'reset') {
      const p = validatePassword(password);
      if (!p.ok) return setError(p.error);
    }
    setBusy(true);
    try {
      if (mode === 'login') {
        await signIn(email.trim(), password);
        go(next);
      } else if (mode === 'register') {
        const r = await signUp(name.trim().replace(/\s+/g, ' '), email.trim(), password);
        if (r === 'signed_in') go(next);
        else { setMode('confirm'); setPassword(''); }
      } else if (mode === 'forgot') {
        await recoverPassword(email.trim());
        setInfo('Se existir uma conta com este email, enviámos um link para redefinir a palavra-passe.');
      } else if (mode === 'reset') {
        await updatePassword(password);
        go('/conta');
      }
    } catch (err) {
      if (err instanceof AuthError && err.code === 'email_not_confirmed') { setMode('confirm'); setError(''); }
      else setError(err instanceof AuthError ? err.message : 'Não foi possível concluir o pedido. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setError(''); setInfo(''); setBusy(true);
    try { await resendConfirmation(email.trim()); setInfo('Email reenviado. Verifique também a pasta de spam.'); }
    catch (err) { setError(err instanceof AuthError ? err.message : 'Não foi possível reenviar o email agora.'); }
    finally { setBusy(false); }
  }

  const c = COPY[mode];
  return (
    <div className="auth">
      <aside className="auth-side">
        <img className="auth-logo" src="/logo-2.png" alt="Sound Smooth" />
        <div className="auth-pitch">
          <h2>Cada palavra <em>no seu tempo.</em></h2>
          <ul>
            <li><NICheck />Letras sincronizadas palavra a palavra</li>
            <li><NICheck />Exportação MP4 direto no navegador</li>
            <li><NICheck />O áudio nunca sai do seu dispositivo</li>
          </ul>
        </div>
        <small>Sound Smooth · by BUG Shop Apps</small>
      </aside>

      <main className="auth-main">
        <button type="button" className="auth-back" onClick={home}><NIBack /> Voltar ao editor</button>
        <div className="auth-form">
          <img className="auth-logo m" src="/logo-2.png" alt="Sound Smooth" />
          <h1>{c.title}</h1>
          {mode === 'confirm' ? (
            <>
              <p className="auth-lead">Enviámos um link de confirmação{email ? <> para <b>{email}</b></> : ''}. Abra-o para ativar a conta e depois inicie sessão.</p>
              {info && <p className="note info" role="status">{info}</p>}
              {error && <p className="note err" role="alert">{error}</p>}
              <div className="acts">
                <button type="button" className="btn primary" onClick={() => switchTo('login')}>Já confirmei, entrar</button>
                <button type="button" className="btn" disabled={busy || !validateEmail(email)} onClick={() => void resend()}>Reenviar email</button>
              </div>
              {!validateEmail(email) && <p className="mut small-t">Para reenviar, indique o email no início de sessão.</p>}
            </>
          ) : (
            <>
              <p className="auth-lead">{c.lead}</p>
              {!enabled && <p className="note err">As contas ainda não estão ativas neste ambiente. O Sound Smooth continua a funcionar sem conta.</p>}
              {info && <p className="note info" role="status">{info}</p>}
              <form onSubmit={submit} noValidate>
                {mode === 'register' && (
                  <label className="fld"><span>Nome</span><input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} required /></label>
                )}
                {mode !== 'reset' && (
                  <label className="fld"><span>Email</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" required /></label>
                )}
                {mode !== 'forgot' && (
                  <label className="fld">
                    <span>{mode === 'reset' ? 'Nova palavra-passe' : 'Palavra-passe'}</span>
                    <span className="pw">
                      <input type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={8} required />
                      <button type="button" className="pw-t" onClick={() => setShow((v) => !v)} aria-pressed={show}>{show ? 'Ocultar' : 'Mostrar'}</button>
                    </span>
                    {(mode === 'register' || mode === 'reset') && (
                      <span className={`pw-h ${pw >= 8 ? 'ok' : ''}`}>{pw >= 8 ? 'Comprimento suficiente' : `Mínimo de 8 caracteres (${pw}/8)`}</span>
                    )}
                  </label>
                )}
                {error && <p className="note err" role="alert">{error}</p>}
                <button type="submit" className="btn primary wide big" disabled={busy || !enabled}>{busy ? 'Aguarde…' : c.cta}</button>
              </form>
              <div className="auth-links">
                {mode === 'login' && (<>
                  <button type="button" onClick={() => switchTo('forgot')}>Esqueci a palavra-passe</button>
                  <button type="button" onClick={() => switchTo('register')}>Criar conta</button>
                </>)}
                {mode === 'register' && <button type="button" onClick={() => switchTo('login')}>Já tenho conta</button>}
                {mode === 'forgot' && <button type="button" onClick={() => switchTo('login')}>Voltar ao início de sessão</button>}
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
