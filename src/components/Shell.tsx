import type { ReactNode } from 'react';
import { FORMAT_LABEL } from '../lib/audioFormats';
import { LYRIC_EFFECTS, type LyricEffect } from '../lib/effects';
import type { Route } from '../saas/router';
import { isAccountRoute } from '../saas/router';
import type { Player } from '../usePlayer';
import { FontPicker } from './Panels';
import {
  NIActivity, NICard, NICrown, NIEditor, NIFolder, NIGear, NILyrics, NIMusic, NIOut, NIPause, NIPlay, NIRecord, NIShield, NISliders,
  NIUpload, NIUser, NIDownload, NIClock,
} from './NavIcons';

export const initials = (name: string | null | undefined, email: string | null | undefined): string => {
  const src = (name ?? '').trim() || (email ?? '').split('@')[0] || '?';
  const parts = src.split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
};

export function Avatar({ name, email, size = 36 }: { name: string | null | undefined; email: string | null | undefined; size?: number }) {
  return <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden="true">{initials(name, email)}</span>;
}

export interface EditorState {
  layout: 1 | 2;
  setLayout: (l: 1 | 2) => void;
  effect: LyricEffect;
  setEffect: (e: LyricEffect) => void;
  bgMode: 'cover' | 'red';
  setBgMode: (m: 'cover' | 'red') => void;
  fontId: string;
  setFont: (id: string) => void;
}

/** Controlos de estilo do editor — iguais na sidebar (desktop) e na folha inferior (mobile). */
export function StyleControls({ ed }: { ed: EditorState }) {
  return (
    <div className="ctl">
      <div className="ctl-row">
        <span className="ctl-lbl">Layout</span>
        <div className="seg" role="group" aria-label="Layout">
          <button type="button" className={ed.layout === 1 ? 'on' : ''} aria-pressed={ed.layout === 1} onClick={() => ed.setLayout(1)}>01</button>
          <button type="button" className={ed.layout === 2 ? 'on' : ''} aria-pressed={ed.layout === 2} onClick={() => ed.setLayout(2)}>02</button>
        </div>
      </div>
      <div className="ctl-row">
        <span className="ctl-lbl">Estilo da legenda</span>
        <div className="seg" role="group" aria-label="Estilo da legenda">
          {LYRIC_EFFECTS.map((e) => (
            <button key={e.id} type="button" title={e.hint} className={ed.effect === e.id ? 'on' : ''} aria-pressed={ed.effect === e.id} onClick={() => ed.setEffect(e.id)}>{e.label}</button>
          ))}
        </div>
      </div>
      <div className="ctl-row">
        <span className="ctl-lbl">Fundo</span>
        <div className="seg" role="group" aria-label="Fundo">
          <button type="button" className={ed.bgMode === 'cover' ? 'on' : ''} aria-pressed={ed.bgMode === 'cover'} onClick={() => ed.setBgMode('cover')}>Capa</button>
          <button type="button" className={ed.bgMode === 'red' ? 'on' : ''} aria-pressed={ed.bgMode === 'red'} onClick={() => ed.setBgMode('red')}>Vermelho</button>
        </div>
      </div>
      <FontPicker fontId={ed.fontId} onFont={ed.setFont} />
    </div>
  );
}

interface NavItemProps { icon: ReactNode; label: string; active?: boolean; onClick?: () => void; badge?: ReactNode; disabled?: boolean }
function NavItem({ icon, label, active, onClick, badge, disabled }: NavItemProps) {
  return (
    <button type="button" className={`nav-i ${active ? 'on' : ''}`} onClick={onClick} disabled={disabled} aria-current={active ? 'page' : undefined}>
      <span className="nav-ic">{icon}</span><span className="nav-tx">{label}</span>{badge}
    </button>
  );
}

export type Panel = null | 'queue' | 'lyrics' | 'export' | 'style' | 'history';

export interface SideProps {
  route: Route;
  panel: Panel;
  setPanel: (p: Panel) => void;
  go: (r: Route) => void;
  onUpload: () => void;
  tracks: number;
  ed: EditorState;
  authEnabled: boolean;
  user: { name: string | null; email: string | null } | null;
  plan: 'free' | 'vip';
  isAdmin: boolean;
}

export function Sidebar(s: SideProps) {
  const editor = s.route === '';
  return (
    <aside className="side" aria-label="Navegação">
      <button type="button" className="side-brand" onClick={() => s.go('')} aria-label="Sound Smooth, ir para o editor">
        <img src="/logo-2.png" alt="Sound Smooth" />
      </button>

      <nav className="side-scroll">
        <div className="grp">
          <h2 className="grp-h">Editor</h2>
          <NavItem icon={<NIEditor />} label="Editor" active={editor} onClick={() => s.go('')} />
          <button type="button" className="btn primary wide" onClick={s.onUpload}><NIUpload /> Carregar música</button>
          <StyleControls ed={s.ed} />
        </div>

        <div className="grp">
          <h2 className="grp-h">Conteúdos</h2>
          <NavItem icon={<NIMusic />} label="Músicas" active={s.panel === 'queue'} onClick={() => s.setPanel(s.panel === 'queue' ? null : 'queue')} badge={s.tracks > 0 ? <span className="count">{s.tracks}</span> : null} />
          <NavItem icon={<NILyrics />} label="Letras" active={s.panel === 'lyrics'} onClick={() => s.setPanel(s.panel === 'lyrics' ? null : 'lyrics')} />
          <NavItem icon={<NIClock />} label="Histórico" active={s.panel === 'history'} onClick={() => s.setPanel(s.panel === 'history' ? null : 'history')} />
          <NavItem icon={<NIFolder />} label="Projetos" disabled badge={<span className="soon">Em breve</span>} />
        </div>

        {s.authEnabled && (
          <div className="grp">
            <h2 className="grp-h">Conta</h2>
            {s.user ? (
              <>
                <NavItem icon={<NIUser />} label="Perfil" active={s.route === '/conta'} onClick={() => s.go('/conta')} />
                <NavItem icon={<NICrown />} label="Plano" active={s.route === '/conta/plano'} onClick={() => s.go('/conta/plano')} />
                <NavItem icon={<NICard />} label="Pagamentos" active={s.route === '/conta/pagamentos'} onClick={() => s.go('/conta/pagamentos')} />
                <NavItem icon={<NIGear />} label="Definições" active={s.route === '/conta/definicoes'} onClick={() => s.go('/conta/definicoes')} />
              </>
            ) : (
              <div className="side-cta">
                <p>Guarde as suas preferências e desbloqueie o VIP.</p>
                <button type="button" className="btn wide" onClick={() => s.go('/entrar')}>Entrar ou criar conta</button>
              </div>
            )}
          </div>
        )}

        {s.isAdmin && (
          <div className="grp">
            <h2 className="grp-h">Administração</h2>
            <NavItem icon={<NIShield />} label="Painel administrativo" active={s.route === '/admin'} onClick={() => s.go('/admin')} />
          </div>
        )}
      </nav>

      {s.authEnabled && s.user && (
        <button type="button" className="side-user" onClick={() => s.go('/conta')}>
          <Avatar name={s.user.name} email={s.user.email} />
          <span className="su-tx"><b>{s.user.name ?? s.user.email}</b><small>{s.user.email}</small></span>
          <span className={`tag ${s.plan === 'vip' ? 'vip' : ''}`}>{s.plan === 'vip' ? 'VIP' : 'FREE'}</span>
        </button>
      )}
    </aside>
  );
}

/** Barra superior do editor: contexto da música + as duas ações principais. */
export function TopBar({ p, onRecord, onExport, exportOpen, route, go, authEnabled, user }: {
  p: Player; onRecord: () => void; onExport: () => void; exportOpen: boolean; route: Route; go: (r: Route) => void; authEnabled: boolean;
  user: { name: string | null; email: string | null } | null;
}) {
  const empty = p.tracks.length === 0;
  const editor = route === '';
  return (
    <header className="tbar">
      <img className="bar-logo" src="/logo-2.png" alt="Sound Smooth" onClick={() => go('')} />
      <div className="bar-ctx">
        {editor ? (
          p.current ? <><b>{p.current.title}</b><small>{p.current.artist || 'Artista desconhecido'}</small></> : <><b>Novo projeto</b><small>{FORMAT_LABEL}</small></>
        ) : null}
      </div>
      <div className="bar-act">
        {editor && (
          <>
            <button type="button" className="btn" onClick={onRecord} disabled={empty} aria-label="Modo de gravação"><NIRecord /><span className="lbl-d">Gravação</span></button>
            <button type="button" className={`btn primary ${exportOpen ? 'pressed' : ''}`} onClick={onExport} disabled={empty} aria-label="Exportar MP4"><NIDownload /><span className="lbl-d">Exportar MP4</span></button>
          </>
        )}
        {authEnabled && (
          <button type="button" className="bar-me" onClick={() => go(user ? '/conta' : '/entrar')} aria-label={user ? 'Conta' : 'Entrar'}>
            {user ? <Avatar name={user.name} email={user.email} size={32} /> : <span className="btn small">Entrar</span>}
          </button>
        )}
      </div>
    </header>
  );
}

/** Navegação inferior (smartphone). */
export function BottomNav({ route, panel, setPanel, go, authEnabled, hasUser }: {
  route: Route; panel: SideProps['panel']; setPanel: SideProps['setPanel']; go: (r: Route) => void; authEnabled: boolean; hasUser: boolean;
}) {
  const tab = (id: string, label: string, icon: ReactNode, on: boolean, fn: () => void) => (
    <button key={id} type="button" className={`bn ${on ? 'on' : ''}`} onClick={fn} aria-current={on ? 'page' : undefined}>{icon}<span>{label}</span></button>
  );
  const editorOn = route === '' && panel === null;
  return (
    <nav className="bnav" aria-label="Navegação principal">
      {tab('ed', 'Editor', <NIEditor />, editorOn, () => { setPanel(null); go(''); })}
      {tab('mu', 'Músicas', <NIMusic />, panel === 'queue', () => { go(''); setPanel(panel === 'queue' ? null : 'queue'); })}
      {tab('ly', 'Letra', <NILyrics />, panel === 'lyrics', () => { go(''); setPanel(panel === 'lyrics' ? null : 'lyrics'); })}
      {tab('st', 'Estilo', <NISliders />, panel === 'style', () => { go(''); setPanel(panel === 'style' ? null : 'style'); })}
      {authEnabled && tab('ac', 'Conta', <NIUser />, isAccountRoute(route) || route === '/entrar' || route === '/admin', () => { setPanel(null); go(hasUser ? '/conta' : '/entrar'); })}
    </nav>
  );
}

/** Mini reprodutor: aparece fora do editor para a música continuar a ser controlável. */
export function MiniPlayer({ p, onOpen }: { p: Player; onOpen: () => void }) {
  if (!p.current) return null;
  return (
    <div className="mini">
      <button type="button" className="mini-main" onClick={onOpen} aria-label="Voltar ao editor">
        {p.current.cover ? <img src={p.current.cover} alt="" /> : <img className="sym" src="/logo.png" alt="" />}
        <span><b>{p.current.title}</b><small>{p.current.artist || 'Artista desconhecido'}</small></span>
      </button>
      <button type="button" className="mini-pp" onClick={p.toggle} aria-label={p.playing ? 'Pausar' : 'Reproduzir'}>{p.playing ? <NIPause /> : <NIPlay />}</button>
    </div>
  );
}

export { NIActivity, NIOut, NIClock };
