import { useEffect, useRef, useState } from 'react';
import type { Player } from '../usePlayer';
import type { Entitlements, ExportQuality } from '../saas/plans';
import { exportSupport, frameSize } from '../export/format';
import { probeQuality, type QualityCaps } from '../export/codecs';
import { IconClose } from './Icons';
import type { LyricFont } from '../lib/fonts';
import type { LyricEffect } from '../lib/effects';
import type { LayoutId, Typo } from '../../shared/style';

interface Props {
  p: Player;
  layout: LayoutId;
  palette: string[];
  ent: Entitlements;
  lyricFont: LyricFont;
  effect: LyricEffect;
  typo: Typo;
  onClose: () => void;
}

const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '').trim() || 'sound-smooth';

export function ExportPanel({ p, layout, palette, ent, lyricFont, effect, typo, onClose }: Props) {
  const t = p.current;
  const total = Math.floor(p.duration || t?.duration || 0);
  const support = exportSupport();

  const [quality, setQuality] = useState<ExportQuality>(ent.exportQualities[0] ?? 720);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(total);
  const [controls, setControls] = useState(true);
  const [status, setStatus] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState<{ url: string; name: string } | null>(null);
  const abort = useRef<AbortController | null>(null);
  // O que este aparelho realmente consegue codificar, por qualidade (null = a verificar). Não prometemos 1080p às cegas.
  const [caps, setCaps] = useState<Record<number, QualityCaps> | null>(null);
  const qualities = ent.exportQualities.join(',');
  useEffect(() => {
    if (!support.ok) return;
    let alive = true;
    setCaps(null);
    void Promise.all(ent.exportQualities.map(async (q) => { const { w, h } = frameSize(layout, q); return [q, await probeQuality(w, h).catch(() => ({ avc: false, vp9: false }))] as const; }))
      .then((rows) => { if (alive) setCaps(Object.fromEntries(rows)); });
    return () => { alive = false; };
  }, [layout, qualities]); // eslint-disable-line react-hooks/exhaustive-deps
  const okQ = (q: ExportQuality) => !caps || caps[q]?.avc || caps[q]?.vp9;
  // se a qualidade escolhida não é suportada, passa automaticamente à melhor suportada
  useEffect(() => {
    if (!caps || okQ(quality)) return;
    const alt = [...ent.exportQualities].sort((a, b) => b - a).find((q) => okQ(q));
    if (alt) setQuality(alt);
  }, [caps]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setStart(0);
    setEnd(total);
  }, [t?.id, total]);

  useEffect(() => () => {
    abort.current?.abort();
    if (result) URL.revokeObjectURL(result.url);
  }, [result]);

  if (!t) return null;

  const len = Math.max(0, end - start);
  const invalid = len < 1 || start < 0 || end > total;

  const run = async () => {
    p.pause();
    setStatus('running');
    setError('');
    setNotice('');
    setProgress(0);
    if (result) URL.revokeObjectURL(result.url);
    setResult(null);
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      const { exportMp4 } = await import('../export/exportVideo');
      const blob = await exportMp4({
        track: t,
        layout,
        palette,
        quality,
        lyricFont,
        effect,
        typo,
        onNotice: (m) => setNotice(m),
        start,
        end,
        showControls: controls,
        volume: p.muted ? 0 : p.volume,
        signal: ctrl.signal,
        onProgress: (f, s) => { setProgress(f); setStage(s); },
      });
      const name = `${safeName(`${t.artist ? t.artist + ' - ' : ''}${t.title}`)} (${quality}p).mp4`;
      const url = URL.createObjectURL(blob);
      setResult({ url, name });
      setStatus('done');
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
    } catch (e) {
      if ((e as Error).name === 'AbortError') {
        setStatus('idle');
      } else {
        setError((e as Error).message || 'Falha na exportação.');
        setStatus('error');
      }
    }
  };

  const dims = (q: ExportQuality) => {
    const { w, h } = frameSize(layout, q);
    return `${w}×${h}`;
  };

  return (
    <aside className="panel" aria-label="Exportar MP4">
      <header>
        <h2>Exportar MP4</h2>
        <button type="button" className="ghost" aria-label="Fechar" onClick={onClose}><IconClose /></button>
      </header>

      {!support.ok && <p className="err">{support.reason}</p>}

      <div className="field">
        <span className="lbl">Qualidade (lado menor do vídeo)</span>
        <div className="opts">
          {ent.exportQualities.map((q) => (
            <button key={q} type="button" className={`opt ${quality === q ? 'on' : ''}`} disabled={status === 'running' || !okQ(q)} onClick={() => setQuality(q)}>
              <b>{q}p</b>
              <small>
                {dims(q)} · {!caps ? 'a verificar o aparelho…' : !okQ(q) ? 'não suportado neste aparelho' : !caps[q].avc ? 'VP9 (H.264 indisponível)' : q === 720 ? 'mais rápido' : 'Full HD, ficheiro maior'}
              </small>
            </button>
          ))}
        </div>
      </div>

      {caps && ent.exportQualities.some((q) => !okQ(q)) && (
        <p className="hint">Este aparelho não consegue exportar em {ent.exportQualities.filter((q) => !okQ(q)).map((q) => `${q}p`).join(' / ')}. Use {[...ent.exportQualities].filter(okQ).map((q) => `${q}p`).join(' ou ') || 'outro browser (Chrome ou Edge recentes)'}.</p>
      )}

      <div className="opts">
        <label className="field">
          <span className="lbl">Início (s)</span>
          <input type="number" min={0} max={total} value={start} disabled={status === 'running'} onChange={(e) => setStart(Math.max(0, Number(e.target.value) || 0))} />
        </label>
        <label className="field">
          <span className="lbl">Fim (s)</span>
          <input type="number" min={0} max={total} value={end} disabled={status === 'running'} onChange={(e) => setEnd(Math.min(total, Number(e.target.value) || 0))} />
        </label>
      </div>
      <p className="hint">
        Duração: {len}s de {total}s.
      </p>

      {effect === 'editletter' || effect === 'editstar' || effect === 'smartbg' || effect === 'smartmove' || effect === 'mediaedit' || effect === 'cartoon' ? (
        <p className="hint">{effect === 'cartoon' ? 'Cartoon Singing' : effect === 'mediaedit' ? 'Media Edit' : effect === 'smartmove' ? 'Movimento Inteligente' : effect === 'smartbg' ? 'Fundo Inteligente' : effect === 'editstar' ? 'Edit Star' : 'Edit Letter'} exporta a composição a ecrã inteiro, sem capa nem controlos.</p>
      ) : (
        <label className="chk">
          <input type="checkbox" checked={controls} disabled={status === 'running'} onChange={(e) => setControls(e.target.checked)} />
          Incluir controlos no vídeo
        </label>
      )}

      {!t.synced && t.lyrics.length > 0 && (
        <p className="hint">A letra desta música não está sincronizada, por isso não aparece no vídeo. Sincronize-a no painel Letra.</p>
      )}
      {!t.lyrics.length && <p className="hint">Sem letra: o vídeo terá só o fundo, a capa e os controlos.</p>}

      {status === 'running' ? (
        <>
          <div className="bar"><i style={{ width: `${progress * 100}%` }} /></div>
          <p className="hint">{stage}</p>
          <button type="button" className="btn wide" onClick={() => abort.current?.abort()}>Cancelar</button>
        </>
      ) : (
        <button type="button" className="btn primary wide" disabled={!support.ok || invalid || !caps || !okQ(quality)} onClick={run}>Exportar MP4</button>
      )}

      {notice && status !== 'error' && <p className="hint">{notice}</p>}
      {status === 'error' && <p className="err">{error}</p>}
      {status === 'done' && result && (
        <p className="hint">
          Concluído. Se o download não começou, <a href={result.url} download={result.name} style={{ color: '#fff' }}>guarde aqui</a>.
        </p>
      )}
      <p className="hint">O vídeo é gerado no seu aparelho; nada é enviado para servidores. Mantenha esta aba aberta durante a exportação.</p>
    </aside>
  );
}
