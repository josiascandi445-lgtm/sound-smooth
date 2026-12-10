import { useEffect, useState } from 'react';
import type { Player } from '../usePlayer';
import type { Track } from '../types';
import { hasTimestamps, parseLrc, plainToLines } from '../lib/lrc';
import { FORMAT_LABEL } from '../lib/audioFormats';
import { IconClose, IconTrash, IconUpload } from './Icons';

export function QueuePanel({ p, onAdd, onClose }: { p: Player; onAdd: () => void; onClose: () => void }) {
  return (
    <aside className="panel" aria-label="Músicas">
      <header>
        <h2>Músicas</h2>
        <button type="button" className="ghost" aria-label="Fechar" onClick={onClose}><IconClose /></button>
      </header>
      <button type="button" className="btn primary wide" onClick={onAdd}><IconUpload /> Adicionar música</button>
      <p className="hint">Formatos: {FORMAT_LABEL}.</p>
      <ul className="queue">
        {p.tracks.map((t, i) => (
          <li key={t.id} className={i === p.index ? 'on' : ''}>
            <button type="button" className="q-main" onClick={() => p.playIndex(i)}>
              {t.cover ? <img src={t.cover} alt="" /> : <img className="sym" src="/logo.png" alt="" />}
              <span>
                <b>{t.title}</b>
                <small>
                  {t.artist || 'Artista desconhecido'}
                  {t.error ? ' · erro' : t.lookup === 'loading' ? ' · a procurar…' : ''}
                </small>
              </span>
            </button>
            <button type="button" className="ghost" aria-label={`Remover ${t.title}`} onClick={() => p.removeTrack(t.id)}>
              <IconTrash />
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}

const sourceLabel: Record<Track['lyricsSource'], string> = {
  file: 'do ficheiro',
  lrclib: 'LRCLIB',
  manual: 'manual',
  none: '',
};

export function LyricsPanel({ p, onClose }: { p: Player; onClose: () => void }) {
  const t = p.current;
  const [draft, setDraft] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [marks, setMarks] = useState<number[]>([]);

  useEffect(() => {
    setSyncing(false);
    setMarks([]);
    setDraft('');
  }, [t?.id]);

  const mark = () => {
    if (!t) return;
    const at = p.audio.currentTime;
    const nextMarks = [...marks, at];
    if (nextMarks.length >= t.lyrics.length) {
      p.updateTrack(t.id, {
        lyrics: t.lyrics.map((l, i) => ({ text: l.text, time: nextMarks[i] })),
        synced: true,
        lyricsSource: 'manual',
        offset: 0,
      });
      setSyncing(false);
      setMarks([]);
    } else setMarks(nextMarks);
  };

  useEffect(() => {
    if (!syncing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        mark();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!t) {
    return (
      <aside className="panel">
        <header><h2>Letra</h2><button type="button" className="ghost" aria-label="Fechar" onClick={onClose}><IconClose /></button></header>
        <p className="hint">Carregue uma música primeiro.</p>
      </aside>
    );
  }

  const apply = () => {
    const text = draft.trim();
    if (!text) return;
    if (hasTimestamps(text)) {
      const lines = parseLrc(text);
      if (lines.length) p.updateTrack(t.id, { lyrics: lines, synced: true, lyricsSource: 'manual', offset: 0 });
    } else {
      p.updateTrack(t.id, { lyrics: plainToLines(text), synced: false, lyricsSource: 'manual', offset: 0 });
    }
    setDraft('');
  };

  const status = !t.lyrics.length
    ? t.lookup === 'loading' ? 'A procurar letra…' : t.lookup === 'unavailable' ? 'Sem letra. A pesquisa online não está disponível neste ambiente.' : 'Sem letra encontrada.'
    : t.synced ? `Letra sincronizada (LRC) · ${sourceLabel[t.lyricsSource]}` : `Letra sem sincronização · ${sourceLabel[t.lyricsSource]}`;

  const startSync = () => {
    setMarks([]);
    setSyncing(true);
    p.seek(0);
    p.play();
  };

  return (
    <aside className="panel" aria-label="Letra">
      <header>
        <h2>Letra</h2>
        <button type="button" className="ghost" aria-label="Fechar" onClick={onClose}><IconClose /></button>
      </header>
      <p className="hint">{status}</p>

      {syncing ? (
        <div className="syncbox">
          <small>Linha {marks.length + 1} de {t.lyrics.length}</small>
          <p className="cur">{t.lyrics[marks.length]?.text}</p>
          <p className="nxt">{t.lyrics[marks.length + 1]?.text}</p>
          <button type="button" className="btn primary wide" onClick={mark}>Marcar agora (Enter)</button>
          <div className="row">
            <button type="button" className="btn" onClick={() => setMarks((m) => m.slice(0, -1))} disabled={!marks.length}>Desfazer</button>
            <button type="button" className="btn" onClick={() => { setSyncing(false); setMarks([]); }}>Cancelar</button>
          </div>
          <p className="hint">Carregue quando a linha começar a ser cantada. A música toca a partir do início.</p>
        </div>
      ) : (
        <>
          {t.lyrics.length > 0 && !t.synced && (
            <button type="button" className="btn primary wide" onClick={startSync}>Sincronizar manualmente</button>
          )}
          {t.synced && (
            <div className="row center">
              <button type="button" className="btn" onClick={() => p.updateTrack(t.id, { offset: Math.round((t.offset - 0.5) * 10) / 10 })}>Letra mais tarde −0,5 s</button>
              <b>{t.offset.toFixed(1)} s</b>
              <button type="button" className="btn" onClick={() => p.updateTrack(t.id, { offset: Math.round((t.offset + 0.5) * 10) / 10 })}>Letra mais cedo +0,5 s</button>
            </div>
          )}
          <label className="lbl" htmlFor="draft">Colar letra (LRC com tempos ou texto simples)</label>
          <textarea id="draft" rows={8} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={'[00:12.30] Primeira linha\n[00:16.80] Segunda linha'} />
          <div className="row">
            <button type="button" className="btn" onClick={apply} disabled={!draft.trim()}>Aplicar letra</button>
            <button type="button" className="btn" onClick={() => p.retryLookup(t.id)} disabled={t.lookup === 'loading'}>Procurar online</button>
          </div>
        </>
      )}
    </aside>
  );
}
