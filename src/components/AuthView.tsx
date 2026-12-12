import { useState, type FormEvent } from 'react';
import { validateEmail, validateName, validatePassword } from '../../shared/accounts';
import { AuthError, recoverPassword, signIn, signUp, updatePassword } from '../saas/auth';
import { go, home } from '../saas/router';
import { NIBack } from './NavIcons';

type Mode = 'login' | 'register' | 'forgot' | 'reset';

interface Props {
  mode?: Mode;
  /** rota para onde ir depois de entrar */
  next?: '/conta' | '/admin' | '';
  enabled: boolean;
  notice?: string | null;
}

export function AuthView({ mode: initial = 'login', next = '/conta', enabled, notice }: Props) {
  const [mode, setMode] = useState<Mode>(initial);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState(notice ?? '');

  const switchTo = (m: Mode) => { setMode(m); setError(''); setInfo(''); };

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
        else { setInfo('Enviámos um email de confirmação. Abra o link para ativar a conta e depois inicie sessão.'); setMode('login'); setPassword(''); }
      } else if (mode === 'forgot') {
        await recoverPassword(email.trim());
        setInfo('Se existir uma conta com este email, enviámos um link para redefinir a palavra-passe.');
      } else {
        await updatePassword(password);
        setInfo('Palavra-passe atualizada.');
        go('/conta');
      }
    } catch (err) {
      setError(err instanceof AuthError ? err.message : 'Não foi possível concluir o pedido. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  const title = { login: 'Iniciar sessão', register: 'Criar conta', forgot: 'Recuperar palavra-passe', reset: 'Nova palavra-passe' }[mode];

  return (
    <div className="auth">
      <div className="auth-top"><button type="button" className="auth-back" onClick={home}><NIBack /> Voltar ao Sound Smooth</button></div>
      <main className="auth-card">
        <img className="auth-logo" src="/logo-2.png" alt="Sound Smooth" />
        <h1>{title}</h1>
        {!enabled && <p className="note err">As contas ainda não estão ativas neste ambiente. O Sound Smooth continua a funcionar sem conta.</p>}
        {info && <p className="note info" role="status">{info}</p>}
        <form onSubmit={submit} noValidate>
          {mode === 'register' && (
            <label>Nome<input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} required /></label>
          )}
          {mode !== 'reset' && (
            <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></label>
          )}
          {mode !== 'forgot' && (
            <label>{mode === 'reset' ? 'Nova palavra-passe' : 'Palavra-passe'}
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={8} required />
            </label>
          )}
          {error && <p className="note err" role="alert">{error}</p>}
          <button type="submit" className="btn primary wide big" disabled={busy || !enabled}>
            {busy ? 'Aguarde…' : { login: 'Entrar', register: 'Criar conta', forgot: 'Enviar link', reset: 'Guardar' }[mode]}
          </button>
        </form>
        <div className="auth-links">
          {mode === 'login' && (<>
            <button type="button" onClick={() => switchTo('forgot')}>Esqueci a palavra-passe</button>
            <button type="button" onClick={() => switchTo('register')}>Criar conta</button>
          </>)}
          {mode === 'register' && <button type="button" onClick={() => switchTo('login')}>Já tenho conta</button>}
          {mode === 'forgot' && <button type="button" onClick={() => switchTo('login')}>Voltar ao início de sessão</button>}
        </div>
        <p className="mut small-t">Não precisa de conta para usar o player e criar os seus vídeos.</p>
      </main>
    </div>
  );
}
