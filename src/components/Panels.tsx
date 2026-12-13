import type React from 'react';
import { useEffect, useState } from 'react';
import type { Player } from '../usePlayer';
import type { Track } from '../types';
import { activeIndex, hasTimestamps, parseLrc, plainToLines } from '../lib/lrc';
import { FORMAT_LABEL } from '../lib/audioFormats';
import { IconClose, IconTrash, IconUpload } from './Icons';
import type { Entitlements } from '../saas/plans';
import { LYRIC_FONTS } from '../lib/fonts';
import { Carousel, type CarouselItem } from './Carousel';
import { BUILTIN_PRESETS, MAX_PRESETS, MAX_PRESET_NAME, presetAllowed, type StylePreset } from '../../shared/style';
import { ALL_LYRIC_EFFECTS } from '../lib/effects';
import { newPresetId } from '../lib/presets';
import type { EditorState } from './Shell';
import type { HistoryItem } from '../lib/history';
import { lyricsQuality, resetLineEstimate, setWordTime, withWordTimings, wordsFor } from '../lib/wordSync';

export function QueuePanel({ p, ent, onAdd, onUpgrade, onClose }: { p: Player; ent: Entitlements; onAdd: () => void; onUpgrade: () => void; onClose: () => void }) {
  const vip = ent.features.premiumCarousel;
  const [view, setView] = useState<'list' | 'cinema'>(() => { try { return localStorage.getItem('ss-queue-view') === 'cinema' ? 'cinema' : 'list'; } catch { return 'list'; } });
  const [sel, setSel] = useState(Math.max(0, p.index));
  useEffect(() => { setSel((s) => Math.min(Math.max(0, s), Math.max(0, p.tracks.length - 1))); }, [p.tracks.length]);
  useEffect(() => { if (p.index >= 0) setSel(p.index); }, [p.index]);
  const show = vip && view === 'cinema' && p.tracks.length > 0;
  const setV = (v: 'list' | 'cinema') => { setView(v); try { localStorage.setItem('ss-queue-view', v); } catch { /* ignora */ } };
  return (
    <aside className={`panel ${show ? 'wide' : ''}`} aria-label="Músicas">
      <header>
        <h2>Músicas</h2>
        <button type="button" className="ghost" aria-label="Fechar" onClick={onClose}><IconClose /></button>
      </header>
      <button type="button" className="btn primary wide" onClick={onAdd}><IconUpload /> Adicionar música</button>
      {p.tracks.length > 1 && (
        <div className="row center">
          <div className="seg" role="group" aria-label="Vista">
            <button type="button" className={view === 'list' || !vip ? 'on' : ''} aria-pressed={view === 'list' || !vip} onClick={() => setV('list')}>Lista</button>
            <button type="button" className={vip && view === 'cinema' ? 'on' : ''} aria-pressed={vip && view === 'cinema'} onClick={() => (vip ? setV('cinema') : onUpgrade())}>Cinema{!vip && <span className="soon" style={{ marginLeft: 6 }}>VIP</span>}</button>
          </div>
        </div>
      )}
      {show ? (
        <>
          <Carousel
            label="Músicas em vista cinema"
            active={Math.min(sel, p.tracks.length - 1)}
            onSelect={setSel}
            onActivate={(i) => p.playIndex(i)}
            playing={p.playing}
            items={p.tracks.map((t) => ({ id: t.id, title: t.title, subtitle: t.artist || 'Artista desconhecido', cover: t.cover, color: t.palette[0] ?? '#8B7CC7' }))}
          />
          <p className="hint">Setas ou arrastar para navegar · clique no cartão central (ou Enter) para reproduzir.</p>
        </>
      ) : (
        <>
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
        </>
      )}
    </aside>
  );
}

export function HistoryPanel({ items, onAdd, onClear, onClose }: { items: HistoryItem[]; onAdd: () => void; onClear: () => void; onClose: () => void }) {
  const fmt = (t: number) => new Date(t).toLocaleDateString('pt-PT', { day: '2-digit', month: 'short' });
  return (
    <aside className="panel" aria-label="Histórico">
      <header>
        <h2>Histórico</h2>
        <button type="button" className="ghost" aria-label="Fechar" onClick={onClose}><IconClose /></button>
      </header>
      <p className="hint">As músicas que carregou neste navegador. Só guardamos o título, o artista e uma miniatura da capa; o ficheiro de áudio nunca sai do seu dispositivo.</p>
      {items.length === 0 ? (
        <p className="hint">Ainda não carregou nenhuma música.</p>
      ) : (
        <ul className="queue">
          {items.map((h) => (
            <li key={h.key}>
              <button type="button" className="q-main" onClick={onAdd} title="Selecionar o ficheiro para retomar">
                {h.cover ? <img src={h.cover} alt="" /> : <img className="sym" src="/logo.png" alt="" />}
                <span><b>{h.title}</b><small>{h.artist || 'Artista desconhecido'} · {fmt(h.at)}</small></span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {items.length > 0 && <button type="button" className="btn wide" onClick={onClear}>Limpar histórico</button>}
    </aside>
  );
}

const sourceLabel: Record<Track['lyricsSource'], string> = {
  file: 'do ficheiro',
  lrclib: 'LRCLIB',
  manual: 'manual',
  none: '',
};

export function FontPicker({ fontId, onFont }: { fontId: string; onFont: (id: string) => void }) {
  return (
    <div className="fontsel">
      <label className="lbl" htmlFor="lyric-font">Tipografia da legenda</label>
      <select id="lyric-font" value={fontId} onChange={(e) => onFont(e.target.value)}>
        {LYRIC_FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
      </select>
      <div className="sample" aria-hidden="true">Sound Smooth · Aa Ça 123</div>
      <small className="hint">Aplica-se ao ecrã e ao vídeo. Exceto Anton e Arial, as fontes são carregadas da internet.</small>
    </div>
  );
}

export function LyricsPanel({ p, ent, onClose }: { p: Player; ent: Entitlements; onClose: () => void }) {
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
        lyrics: withWordTimings(t.lyrics.map((l, i) => ({ text: l.text, time: nextMarks[i] })), true),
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
      if (lines.length) p.updateTrack(t.id, { lyrics: withWordTimings(lines, true), synced: true, lyricsSource: 'manual', offset: 0 });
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
      {t.synced && <QualityBadge lines={t.lyrics} />}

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
          {t.synced && (ent.features.wordEditor ? (
            <WordEditor p={p} t={t} />
          ) : (
            <div className="locked">
              <b>Editor de palavras (VIP)</b>
              <p className="hint">No plano gratuito pode corrigir a letra por linha (acima). No VIP pode ajustar o início e o fim de cada palavra.</p>
            </div>
          ))}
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

function QualityBadge({ lines }: { lines: Track['lyrics'] }) {
  const q = lyricsQuality(lines);
  if (q === 'none') return null;
  const text: Record<Exclude<typeof q, 'none'>, string> = {
    exact: 'Tempos por palavra: exatos (vieram da fonte)',
    manual: 'Tempos por palavra: corrigidos por si',
    mixed: 'Tempos por palavra: mistos (exatos, estimados e/ou corrigidos)',
    estimated: 'Tempos por palavra: ESTIMADOS (não medidos). Corrija o que não bater certo.',
  };
  return <span className={`qual ${q === 'estimated' || q === 'mixed' ? 'warn' : ''}`}>{text[q]}</span>;
}

function WordEditor({ p, t }: { p: Player; t: Track }) {
  const [li, setLi] = useState(() => Math.max(0, activeIndex(t.lyrics, p.time + t.offset)));
  useEffect(() => { setLi(Math.max(0, activeIndex(t.lyrics, p.audio.currentTime + t.offset))); }, [t.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const line = t.lyrics[li];
  const words = line ? wordsFor(line) : null;
  const clampLine = (n: number) => Math.max(0, Math.min(t.lyrics.length - 1, n));
  const nowLyricTime = () => p.audio.currentTime + t.offset;
  const commit = (wi: number, patch: { start?: number; end?: number }) =>
    p.updateTrack(t.id, { lyrics: setWordTime(t.lyrics, li, wi, patch), lyricsSource: 'manual' });
  const num = (v: string) => { const n = parseFloat(v.replace(',', '.')); return Number.isFinite(n) ? n : null; };

  return (
    <div className="wtable">
      <b>Editor de palavras</b>
      <div className="row center">
        <button type="button" className="btn" onClick={() => setLi((i) => clampLine(i - 1))} disabled={li <= 0}>◀</button>
        <small>Linha {li + 1} de {t.lyrics.length}</small>
        <button type="button" className="btn" onClick={() => setLi((i) => clampLine(i + 1))} disabled={li >= t.lyrics.length - 1}>▶</button>
      </div>
      <div className="row">
        <button type="button" className="btn" onClick={() => setLi(clampLine(activeIndex(t.lyrics, p.audio.currentTime + t.offset)))}>Linha atual</button>
        {line && line.time >= 0 && <button type="button" className="btn" onClick={() => { p.seek(Math.max(0, line.time - t.offset - 0.5)); p.play(); }}>Ouvir linha</button>}
        {line && <button type="button" className="btn" onClick={() => p.updateTrack(t.id, { lyrics: resetLineEstimate(t.lyrics, li) })}>Repor estimativa</button>}
      </div>
      {line && <p className="hint"><b style={{ color: '#fff' }}>{line.text || '♪ (sem texto)'}</b></p>}
      {!words && <p className="hint">Esta linha não tem palavras para ajustar.</p>}
      {words?.map((w, wi) => (
        <div className="wrow" key={`${li}-${wi}-${w.start.toFixed(3)}-${w.end.toFixed(3)}`}>
          <span className="wt">{w.text}<i>{w.quality === 'exact' ? 'exato' : w.quality === 'manual' ? 'manual' : 'estimado'}</i></span>
          <input type="text" inputMode="decimal" aria-label={`Início de ${w.text}`} defaultValue={w.start.toFixed(2)} onBlur={(e) => { const n = num(e.target.value); if (n !== null && n !== w.start) commit(wi, { start: n }); }} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
          <input type="text" inputMode="decimal" aria-label={`Fim de ${w.text}`} defaultValue={w.end.toFixed(2)} onBlur={(e) => { const n = num(e.target.value); if (n !== null && n !== w.end) commit(wi, { end: n }); }} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
          <div className="wb">
            <button type="button" onClick={() => commit(wi, { start: nowLyricTime() })}>Início = agora</button>
            <button type="button" onClick={() => commit(wi, { end: nowLyricTime() })}>Fim = agora</button>
          </div>
        </div>
      ))}
      <p className="hint">Tempos em segundos. Toque a música e use "= agora" na palavra que está a ser cantada.</p>
    </div>
  );
}

/** Folha de estilo (smartphone): os mesmos controlos da sidebar do desktop. */
export function StylePanel({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <aside className="panel" aria-label="Estilo">
      <header>
        <h2>Estilo</h2>
        <button type="button" className="ghost" aria-label="Fechar" onClick={onClose}><IconClose /></button>
      </header>
      {children}
    </aside>
  );
}


const ACCENTS = ['#5A3B8C', '#8B7CC7', '#C9C2E3', '#3A3A52'];
const describe = (p: StylePreset): string => `Layout ${String(p.layout).padStart(2, '0')} · ${ALL_LYRIC_EFFECTS.find((e) => e.id === p.effect)?.label ?? p.effect}`;

/** Presets de estilo (VIP): escolher num carrossel, aplicar com um toque e guardar o estilo atual com nome. */
export function PresetsPanel({ ed, onSave, onDelete, onApply, onClose }: {
  ed: EditorState;
  onSave: (p: StylePreset) => void;
  onDelete: (id: string) => void;
  onApply: (p: StylePreset) => void;
  onClose: () => void;
}) {
  const f = ed.features;
  const all = [...BUILTIN_PRESETS, ...ed.presets];
  const [i, setI] = useState(0);
  const [name, setName] = useState('');
  const sel = all[Math.min(i, all.length - 1)];
  const items: CarouselItem[] = all.map((p, k) => ({ id: p.id, title: p.name, subtitle: describe(p), cover: null, color: ACCENTS[k % ACCENTS.length] }));
  const mine = ed.presets.some((p) => p.id === sel?.id);
  const canApply = !!sel && presetAllowed(sel, f);
  const save = () => {
    const n = name.replace(/\s+/g, ' ').trim().slice(0, MAX_PRESET_NAME);
    if (!n || ed.presets.length >= MAX_PRESETS) return;
    onSave({ id: newPresetId(), name: n, layout: ed.layout, effect: ed.effect, bg: ed.bgMode, font: ed.fontId, typo: ed.typo });
    setName('');
    setI(BUILTIN_PRESETS.length + ed.presets.length);
  };
  return (
    <aside className="panel" aria-label="Presets">
      <header>
        <h2>Presets</h2>
        <button type="button" className="ghost" aria-label="Fechar" onClick={onClose}><IconClose /></button>
      </header>
      {!f.presets && <p className="hint">Os presets guardam layout, efeito, fonte, fundo e tipografia num só toque. Guardar os seus próprios presets é uma funcionalidade VIP. Pode ver os incluídos.</p>}
      <Carousel items={items} active={Math.min(i, all.length - 1)} onSelect={setI} onActivate={() => { if (canApply) onApply(sel); else ed.onUpgrade(); }} label="Presets de estilo" />
      {sel && (
        <div className="pre-sel">
          <b>{sel.name}</b>
          <small>{describe(sel)} · {sel.bg === 'red' ? 'fundo vermelho' : 'fundo da capa'}{sel.typo.upper ? ' · maiúsculas' : ''}</small>
          <div className="pre-act">
            <button type="button" className="btn primary" onClick={() => (canApply ? onApply(sel) : ed.onUpgrade())}>{canApply ? 'Aplicar' : 'Requer VIP'}</button>
            {mine && f.presets && <button type="button" className="btn" onClick={() => { onDelete(sel.id); setI(0); }}>Eliminar</button>}
          </div>
        </div>
      )}
      {f.presets ? (
        <div className="pre-save">
          <label className="ctl-lbl" htmlFor="pre-name">Guardar o estilo atual ({ed.presets.length}/{MAX_PRESETS})</label>
          <div className="pre-row">
            <input id="pre-name" type="text" maxLength={MAX_PRESET_NAME} value={name} placeholder="Nome do preset" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />
            <button type="button" className="btn primary" disabled={!name.trim() || ed.presets.length >= MAX_PRESETS} onClick={save}>Guardar</button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn wide" onClick={ed.onUpgrade}>Ver o plano VIP</button>
      )}
    </aside>
  );
}
