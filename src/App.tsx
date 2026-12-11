import { useCallback, useEffect, useRef, useState } from 'react';
import { usePlayer } from './usePlayer';
import { ACCEPT, FORMAT_LABEL } from './lib/audioFormats';
import { DEFAULT_PALETTE } from './lib/palette';
import { Layout1, Layout2 } from './components/Layouts';
import { LyricsPanel, QueuePanel } from './components/Panels';
import { ExportPanel } from './components/ExportPanel';
import { LYRIC_EFFECTS, loadSavedEffect, saveEffect, type LyricEffect } from './lib/effects';
import { ensureFont, fontById, fontStack, loadSavedFontId, saveFontId } from './lib/fonts';
import { useSession } from './saas/session';
import { IconClose, IconEyeOff, IconList, IconLyrics, IconRecord, IconUpload, IconDownload } from './components/Icons';

const RED_PALETTE = ['#d9001c', '#8c0010', '#ff3552', '#3a4fb5'];

export default function App() {
  const [notices, setNotices] = useState<string[]>([]);
  const p = usePlayer((m) => setNotices((n) => [...n, m].slice(-4)));
  const [layout, setLayout] = useState<1 | 2>(1);
  const [bgMode, setBgMode] = useState<'cover' | 'red'>('cover');
  const [panel, setPanel] = useState<null | 'queue' | 'lyrics' | 'export'>(null);
  const session = useSession();
  const [record, setRecord] = useState(false);
  const [hideUi, setHideUi] = useState(false);
  const [fill, setFill] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [fontId, setFontId] = useState(loadSavedFontId);
  const lyricFont = fontById(fontId);
  useEffect(() => {
    document.documentElement.style.setProperty('--lyric-font', fontStack(lyricFont));
    void ensureFont(lyricFont);
  }, [lyricFont]);
  const [effect, setEffect] = useState<LyricEffect>(loadSavedEffect);
  useEffect(() => { document.documentElement.dataset.fx = effect; }, [effect]);
  const chooseEffect = (e: LyricEffect) => { setEffect(e); saveEffect(e); };
  const chooseFont = (id: string) => { setFontId(id); saveFontId(id); };
  const fileRef = useRef<HTMLInputElement>(null);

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

  const palette = bgMode === 'red' ? RED_PALETTE : p.current?.palette ?? DEFAULT_PALETTE;
  const Layout = layout === 1 ? Layout1 : Layout2;
  const empty = p.tracks.length === 0;

  return (
    <div
      className={`app ${record ? 'record' : ''} ${record && hideUi ? 'ui-off' : ''}`}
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
        <header className="topbar">
          <img className="brand" src="/logo-2.png" alt="Sound Smooth by Bug Shop Apps" />
          <nav>
            <button type="button" className="btn primary" onClick={() => fileRef.current?.click()}><IconUpload /> Carregar música</button>
            <div className="seg" role="group" aria-label="Layout">
              <button type="button" className={layout === 1 ? 'on' : ''} onClick={() => setLayout(1)}>Layout 01</button>
              <button type="button" className={layout === 2 ? 'on' : ''} onClick={() => setLayout(2)}>Layout 02</button>
            </div>
            <div className="seg" role="group" aria-label="Efeito da legenda">
              {LYRIC_EFFECTS.map((e) => (
                <button key={e.id} type="button" title={e.hint} className={effect === e.id ? 'on' : ''} onClick={() => chooseEffect(e.id)}>{e.label}</button>
              ))}
            </div>
            <div className="seg" role="group" aria-label="Fundo">
              <button type="button" className={bgMode === 'cover' ? 'on' : ''} onClick={() => setBgMode('cover')}>Fundo da capa</button>
              <button type="button" className={bgMode === 'red' ? 'on' : ''} onClick={() => setBgMode('red')}>Vermelho</button>
            </div>
            <button type="button" className="btn" onClick={() => setPanel(panel === 'queue' ? null : 'queue')}><IconList /> Músicas</button>
            <button type="button" className="btn" onClick={() => setPanel(panel === 'lyrics' ? null : 'lyrics')}><IconLyrics /> Letra</button>
            <button type="button" className="btn" onClick={enterRecord} disabled={empty}><IconRecord /> Gravação</button>
            <button type="button" className="btn primary" onClick={() => setPanel(panel === 'export' ? null : 'export')} disabled={empty}><IconDownload /> Exportar MP4</button>
          </nav>
        </header>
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

      <main className="stage">
        {empty ? (
          <div className="drop">
            <img src="/logo-2.png" alt="Sound Smooth" />
            <button type="button" className="btn primary big" onClick={() => fileRef.current?.click()}><IconUpload /> Carregar música</button>
            <p>ou arraste os ficheiros para aqui</p>
            <small>{FORMAT_LABEL}</small>
          </div>
        ) : (
          <Layout p={p} palette={palette} hideControls={record && hideUi} fill={record && fill} />
        )}
      </main>

      {record && (
        <div className="rec-bar">
          <button type="button" className="btn" onClick={exitRecord}><IconClose /> Sair</button>
          <button type="button" className="btn" onClick={() => setHideUi(true)}><IconEyeOff /> Ocultar interface</button>
          <button type="button" className="btn" onClick={() => setFill((v) => !v)}>{fill ? 'Proporção do layout' : 'Preencher ecrã'}</button>
          <small>H ou duplo clique para mostrar/ocultar · Esc para sair</small>
        </div>
      )}

      {!record && panel === 'queue' && <QueuePanel p={p} onAdd={() => fileRef.current?.click()} onClose={() => setPanel(null)} />}
      {!record && panel === 'lyrics' && <LyricsPanel p={p} ent={session.entitlements} fontId={fontId} onFont={chooseFont} onClose={() => setPanel(null)} />}
      {!record && panel === 'export' && <ExportPanel p={p} layout={layout} palette={palette} ent={session.entitlements} lyricFont={lyricFont} effect={effect} onClose={() => setPanel(null)} />}
      {dragging && <div className="dropveil">Largue a música para carregar</div>}
    </div>
  );
}
