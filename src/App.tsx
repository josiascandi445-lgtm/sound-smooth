import { useCallback, useEffect, useRef, useState } from 'react';
import { usePlayer } from './usePlayer';
import { ACCEPT, FORMAT_LABEL } from './lib/audioFormats';
import { DEFAULT_PALETTE } from './lib/palette';
import { Layout1, Layout2, Layout3, Layout4 } from './components/Layouts';
import { loadHistory, clearHistory, recordTrack, type HistoryItem } from './lib/history';
import { Home } from './components/Home';
import { HistoryPanel, LyricsPanel, PresetsPanel, QueuePanel, StylePanel } from './components/Panels';
import { ExportPanel } from './components/ExportPanel';
import { loadSavedEffect, loadSavedTypo, saveEffect, saveTypo, type LyricEffect } from './lib/effects';
import { loadSavedPresets, savePresetsLocal } from './lib/presets';
import { EffectContext, TypoContext } from './lib/styleContext';
import { EffectDemo, type DemoFx } from './components/EffectDemo';
import { setUnlockIntent } from './saas/unlockIntent';
import { restrictStyle, type LayoutId, type StylePreset, type Typo } from '../shared/style';
import { LYRIC_FONTS, ensureFont, fontById, fontStack, loadSavedFontId, saveFontId } from './lib/fonts';
import { useSession } from './saas/session';
import { bootResult, initAuth, signOut, useAuth } from './saas/auth';
import { go, isAccountRoute, useRoute } from './saas/router';
import { AuthView } from './components/AuthView';
import { AccountView } from './components/AccountView';
import { clearFlash, useFlash } from './saas/flash';
import { AdminView } from './components/AdminView';
import { BottomNav, MiniPlayer, Sidebar, StyleControls, TopBar, type EditorState, type Panel } from './components/Shell';
import { sanitizePrefs } from '../shared/accounts';
import { IconClose, IconEyeOff, IconUpload } from './components/Icons';

const RED_PALETTE = ['#d9001c', '#8c0010', '#ff3552', '#3a4fb5'];

export default function App() {
  const [notices, setNotices] = useState<string[]>([]);
  const p = usePlayer((m) => setNotices((n) => [...n, m].slice(-4)));
  const [layout, setLayout] = useState<LayoutId>(1);
  const [bgMode, setBgMode] = useState<'cover' | 'red'>('cover');
  const [panel, setPanel] = useState<Panel>(null);
  const auth = useAuth();
  const session = useSession(auth.accessToken, auth.ready);
  const flash = useFlash();
  useEffect(() => { if (auth.session) clearFlash(); }, [auth.session]);
  const route = useRoute();
  const [record, setRecord] = useState(false);
  const [hideUi, setHideUi] = useState(false);
  const [demoFx, setDemoFx] = useState<DemoFx | null>(null);
  const [fill, setFill] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [fontId, setFontId] = useState(loadSavedFontId);
  const lyricFont = fontById(fontId);
  useEffect(() => {
    document.documentElement.style.setProperty('--lyric-font', fontStack(lyricFont));
    void ensureFont(lyricFont);
  }, [lyricFont]);
  const [effect, setEffect] = useState<LyricEffect>(loadSavedEffect);
  const [typo, setTypoState] = useState<Typo>(loadSavedTypo);
  const [presets, setPresets] = useState<StylePreset[]>(loadSavedPresets);
  const setTypo = (t: Typo) => { setTypoState(t); saveTypo(t); };
  // valores efetivos: o que o plano (vindo do backend) não permite cai para o comportamento base
  const features = session.entitlements.features;
  const eff = restrictStyle({ layout, effect, typo }, features);
  useEffect(() => { document.documentElement.dataset.fx = eff.effect; }, [eff.effect]);
  useEffect(() => {
    const st = document.documentElement.style;
    st.setProperty('--ty-size', String(eff.typo.size / 100));
    st.setProperty('--ty-ls', `${eff.typo.spacing / 100}em`);
    st.setProperty('--ty-lh', String(eff.typo.lineHeight / 100));
    st.setProperty('--ty-tt', eff.typo.upper ? 'uppercase' : 'none');
  }, [eff.typo.size, eff.typo.spacing, eff.typo.lineHeight, eff.typo.upper]);
  const chooseFont = (id: string) => { setFontId(id); saveFontId(id); };
  const chooseEffect = (e: LyricEffect) => {
    setEffect(e); saveEffect(e);
    // o Edit Star foi pensado para serifa a negrito: sugere Playfair se ainda está a fonte padrão (continua a poder mudar)
    if (e === 'editstar' && fontId === 'anton') chooseFont('playfair');
    if ((e === 'smartbg' || e === 'smartmove' || e === 'mediaedit') && fontId === 'anton') chooseFont('montserrat');
    if (e === 'cartoon' && fontId === 'anton') chooseFont('patrick');
  };
  const fileRef = useRef<HTMLInputElement>(null);

  /* autenticação: arranca uma vez e trata os links de confirmação / recuperação vindos do email */
  const [history, setHistory] = useState<HistoryItem[]>(() => loadHistory());
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  useEffect(() => {
    void initAuth().then(() => {
      if (bootResult.error) { setAuthNotice(bootResult.error); go('/entrar'); }
      else if (bootResult.type === 'recovery') go('/redefinir');
      else if (bootResult.type === 'signup' || bootResult.type === 'email') { setAuthNotice('Email confirmado. Bem-vindo ao Sound Smooth.'); go('/conta'); }
    });
  }, []);

  /* preferências guardadas na conta: aplicam-se ao entrar e guardam-se quando mudam */
  const prefsLoaded = useRef(false);
  useEffect(() => {
    if (!auth.accessToken) { prefsLoaded.current = false; return; }
    const token = auth.accessToken;
    fetch('/api/account/preferences', { headers: { authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { prefs?: unknown } | null) => {
        const pr = sanitizePrefs(d?.prefs, LYRIC_FONTS.map((f) => f.id));
        if (pr.lyricFont) { setFontId(pr.lyricFont); saveFontId(pr.lyricFont); }
        if (pr.lyricEffect) { setEffect(pr.lyricEffect); saveEffect(pr.lyricEffect); }
        if (pr.layout) setLayout(pr.layout);
        if (pr.typo) setTypo(pr.typo);
        if (pr.presets) { setPresets(pr.presets); savePresetsLocal(pr.presets); }
      })
      .catch(() => {})
      .finally(() => { prefsLoaded.current = true; });
  }, [auth.accessToken ? auth.session?.user.id : null]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!auth.accessToken || !prefsLoaded.current) return;
    const t = setTimeout(() => {
      void fetch('/api/account/preferences', { method: 'PUT', headers: { authorization: `Bearer ${auth.accessToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ lyricFont: fontId, lyricEffect: effect, layout, typo, presets }) }).catch(() => {});
    }, 800);
    return () => clearTimeout(t);
  }, [fontId, effect, layout, typo, presets]); // eslint-disable-line react-hooks/exhaustive-deps

  const ingest = useCallback(
    async (files: File[]) => {
      if (!files.length) return;
      const errors = await p.addFiles(files);
      if (errors.length) setNotices((n) => [...n, ...errors].slice(-4));
    },
    [p.addFiles], // eslint-disable-line react-hooks/exhaustive-deps
  );

  /* arrastar e largar em qualquer parte da página */
  useEffect(() => {
    const over = (e: DragEvent) => { e.preventDefault(); setDragging(true); };
    const leave = (e: DragEvent) => { if (e.relatedTarget === null) setDragging(false); };
    const drop = (e: DragEvent) => {
      e.preventDefault();
      setDragging(false);
      void ingest([...(e.dataTransfer?.files ?? [])]);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, [ingest]);

  /* modo de gravação + ecrã inteiro */
  const enterRecord = async () => {
    setPanel(null);
    setHideUi(false);
    setRecord(true);
    try { await document.documentElement.requestFullscreen?.(); } catch { /* iOS: usa o modo CSS */ }
  };
  const exitRecord = async () => {
    setRecord(false);
    setHideUi(false);
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
  };
  useEffect(() => {
    const onFs = () => { if (!document.fullscreenElement) { setRecord(false); setHideUi(false); } };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  /* atalhos */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'range') return;
      if (e.code === 'Space') { e.preventDefault(); p.toggle(); }
      else if (e.key === 'ArrowLeft') p.seekBy(-5);
      else if (e.key === 'ArrowRight') p.seekBy(5);
      else if (e.key.toLowerCase() === 'h' && record) setHideUi((v) => !v);
      else if (e.key === 'Escape' && record) void exitRecord();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [p, record]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    document.title = p.current ? `${p.current.title} — Sound Smooth` : 'Sound Smooth';
  }, [p.current?.title]); // eslint-disable-line react-hooks/exhaustive-deps

  // histórico local: regista a música atual (metadados + miniatura) quando fica pronta
  const curId = p.current?.id, curTitle = p.current?.title, curCover = p.current?.cover, curDur = p.current?.duration;
  useEffect(() => {
    if (!p.current || p.current.error) return;
    const t = p.current;
    void recordTrack({ title: t.title, artist: t.artist, cover: t.cover, duration: t.duration }).then(setHistory).catch(() => {});
  }, [curId, curTitle, curCover, curDur]); // eslint-disable-line react-hooks/exhaustive-deps

  /* sessão expirada: termina a sessão local e pede novo início de sessão (não deixa a interface num estado incoerente) */
  useEffect(() => {
    if (session.state !== 'expired') return;
    void signOut();
    setAuthNotice('A sua sessão expirou. Inicie sessão novamente.');
    if (route !== '') go('/entrar');
  }, [session.state]); // eslint-disable-line react-hooks/exhaustive-deps

  const palette = bgMode === 'red' ? RED_PALETTE : p.current?.palette ?? DEFAULT_PALETTE;
  const Layout = eff.layout === 1 ? Layout1 : eff.layout === 2 ? Layout2 : eff.layout === 3 ? Layout3 : Layout4;
  const empty = p.tracks.length === 0;

  const ed: EditorState = {
    layout: eff.layout, setLayout, effect: eff.effect, setEffect: chooseEffect, bgMode, setBgMode, fontId, setFont: chooseFont,
    typo: eff.typo, setTypo, features, presets,
    onUpgrade: () => { setPanel(null); go('/conta/plano'); },
    onEffectDemo: (fx: DemoFx) => { setPanel(null); setDemoFx(fx); },
    openPresets: () => setPanel('presets'),
  };
  const applyPreset = (pr: StylePreset) => {
    setLayout(pr.layout); setEffect(pr.effect); saveEffect(pr.effect); setBgMode(pr.bg); chooseFont(pr.font); setTypo(pr.typo);
    setPanel(null);
  };
  const savePresets = (next: StylePreset[]) => { setPresets(next); savePresetsLocal(next); };
  // identidade: base de dados (via /api/me); se ainda não chegou ou falhou, a da própria sessão autenticada
  const identity = session.user ?? (auth.session ? { id: auth.session.user.id, name: auth.session.user.name, email: auth.session.user.email } : null);
  const plan = session.entitlements.plan;
  const onPage = route !== '';
  const authScreen = route === '/entrar' || route === '/redefinir' || ((isAccountRoute(route) || route === '/admin') && auth.ready && !auth.session);
  const closePanel = () => setPanel(null);

  return (
    <div
      className={`app shell ${record ? 'record' : ''} ${record && hideUi ? 'ui-off' : ''}`}
      onDoubleClick={() => record && setHideUi((v) => !v)}
    >
      <input
        ref={fileRef}
        type="file"
        hidden
        multiple
        accept={ACCEPT}
        onChange={(e) => {
          void ingest([...(e.target.files ?? [])]);
          e.target.value = '';
        }}
      />

      {!record && (
        <Sidebar
          route={route} panel={panel} setPanel={setPanel} go={go} onUpload={() => fileRef.current?.click()}
          tracks={p.tracks.length} ed={ed} authEnabled={auth.enabled} user={identity} plan={plan} isAdmin={session.role === 'admin'}
        />
      )}

      <div className="main">
        {!record && (
          <TopBar
            p={p} route={route} go={go} authEnabled={auth.enabled} user={identity}
            onRecord={enterRecord} exportOpen={panel === 'export'} onExport={() => setPanel(panel === 'export' ? null : 'export')}
          />
        )}

        {!record && notices.length > 0 && (
          <div className="notices" role="status">
            {notices.map((n, i) => (
              <p key={i}>
                <span>{n}</span>
                <button type="button" className="ghost" aria-label="Dispensar" onClick={() => setNotices((l) => l.filter((_, j) => j !== i))}><IconClose /></button>
              </p>
            ))}
          </div>
        )}

        {/* o editor fica sempre montado (a música continua a tocar); fora da rota inicial apenas se oculta */}
        <main className={`stage ${empty ? 'home-on' : ''} ${onPage && !record ? 'off' : ''}`}>
          {empty ? (
            <Home onUpload={() => fileRef.current?.click()} go={go} authEnabled={auth.enabled} signedIn={!!auth.session} plan={plan} />
          ) : (
            <EffectContext.Provider value={eff.effect}>
              <TypoContext.Provider value={eff.typo}>
                <Layout p={p} palette={palette} hideControls={record && hideUi} fill={record && fill} />
              </TypoContext.Provider>
            </EffectContext.Provider>
          )}
        </main>

        {!record && onPage && !authScreen && (
          <div className="page-scroll">
            {isAccountRoute(route) && auth.session && auth.accessToken && (
              <AccountView route={route} session={session} identity={identity} accessToken={auth.accessToken} onChanged={session.reload} ed={ed} onGo={go} />
            )}
            {route === '/admin' && auth.session && auth.accessToken && <AdminView accessToken={auth.accessToken} />}
          </div>
        )}
        {!record && onPage && !authScreen && <MiniPlayer p={p} onOpen={() => go('')} />}
      </div>

      {!record && <BottomNav route={route} panel={panel} setPanel={setPanel} go={go} authEnabled={auth.enabled} hasUser={!!auth.session} />}

      {record && (
        <div className="rec-bar">
          <button type="button" className="btn" onClick={exitRecord}><IconClose /> Sair</button>
          <button type="button" className="btn" onClick={() => setHideUi(true)}><IconEyeOff /> Ocultar interface</button>
          <button type="button" className="btn" onClick={() => setFill((v) => !v)}>{fill ? 'Proporção do layout' : 'Preencher ecrã'}</button>
          <small>H ou duplo clique para mostrar/ocultar · Esc para sair</small>
        </div>
      )}

      {!record && demoFx && !features.effectsPremium && (
        <EffectDemo
          fx={demoFx}
          onClose={() => setDemoFx(null)}
          onCreate={() => {
            // o efeito fica escolhido (só entra em vigor com VIP, restrictStyle) e a página do plano mostra de onde veio o pedido
            setEffect(demoFx); saveEffect(demoFx);
            setUnlockIntent(demoFx);
            setDemoFx(null);
            go('/conta/plano');
          }}
        />
      )}

      {!record && panel && <button type="button" className="scrim" aria-label="Fechar painel" onClick={closePanel} />}
      {!record && panel === 'queue' && <QueuePanel p={p} ent={session.entitlements} onAdd={() => fileRef.current?.click()} onUpgrade={() => { closePanel(); go('/conta/plano'); }} onClose={closePanel} />}
      {!record && panel === 'history' && <HistoryPanel items={history} onAdd={() => fileRef.current?.click()} onClear={() => { clearHistory(); setHistory([]); }} onClose={closePanel} />}
      {!record && panel === 'lyrics' && <LyricsPanel p={p} ent={session.entitlements} onClose={closePanel} />}
      {!record && panel === 'style' && <StylePanel onClose={closePanel}><StyleControls ed={ed} /></StylePanel>}
      {!record && panel === 'presets' && <PresetsPanel ed={ed} onApply={applyPreset} onSave={(pr) => savePresets([...presets, pr])} onDelete={(id) => savePresets(presets.filter((x) => x.id !== id))} onClose={closePanel} />}
      {!record && panel === 'export' && <ExportPanel p={p} layout={eff.layout} palette={palette} ent={session.entitlements} lyricFont={lyricFont} effect={eff.effect} typo={eff.typo} onClose={closePanel} />}

      {/* ecrãs de autenticação (por cima de tudo; o player continua a tocar por baixo) */}
      {authScreen && route === '/redefinir' && (auth.session
        ? <AuthView key="reset" mode="reset" enabled={auth.enabled} />
        : auth.ready ? <AuthView key="forgot" mode="forgot" enabled={auth.enabled} notice="O link expirou. Peça um novo." /> : null)}
      {authScreen && route !== '/redefinir' && (auth.session && auth.accessToken && route === '/entrar'
        ? null
        : <AuthView key={`login-${route}`} enabled={auth.enabled} next={route === '/admin' ? '/admin' : '/conta'} notice={authNotice ?? flash ?? (auth.expired ? 'A sua sessão expirou. Inicie sessão novamente.' : null)} />)}
      {dragging && <div className="dropveil">Largue a música para carregar</div>}
    </div>
  );
}
