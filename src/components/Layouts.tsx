import type { CSSProperties } from 'react';
import type { Player } from '../usePlayer';
import { SmartBackground } from './SmartBackground';
import { LyricsView } from './LyricsView';
import { Controls } from './Controls';

export const RATIO = { 1: 720 / 740, 2: 16 / 10 } as const;

interface Props {
  p: Player;
  palette: string[];
  hideControls: boolean;
  fill: boolean;
}

function Cover({ src, className }: { src: string | null; className: string }) {
  return src ? (
    <img className={className} src={src} alt="Capa" draggable={false} />
  ) : (
    <div className={`${className} cover-fallback`}>
      <img src="/logo.png" alt="" draggable={false} />
    </div>
  );
}

function Lyrics({ p, anchor, record }: { p: Player; anchor: number; record: boolean }) {
  const t = p.current;
  const empty = !t
    ? ''
    : t.lookup === 'loading'
      ? 'A procurar a letra…'
      : record
        ? ''
        : 'Sem letra. Abra "Letra" para colar uma letra ou sincronizar manualmente.';
  return (
    <LyricsView
      lines={t?.lyrics ?? []}
      synced={t?.synced ?? false}
      time={p.time + (t?.offset ?? 0)}
      offset={t?.offset ?? 0}
      anchor={anchor}
      onSeek={p.seek}
      empty={empty}
    />
  );
}

/** LAYOUT 01 — "Self Aware": fundo vermelho em profundidade, cabeçalho com capa, letras à esquerda com desfoque progressivo. */
export function Layout1({ p, palette, hideControls, fill }: Props) {
  const t = p.current;
  return (
    <div className={`frame l1 ${fill ? 'fill' : ''}`} style={{ '--ar': RATIO[1] } as CSSProperties}>
      <SmartBackground palette={palette} variant={1} />
      <header className="l1-head">
        <Cover src={t?.cover ?? null} className="l1-cover" />
        <div className="l1-meta">
          <strong>{t?.title ?? 'Sound Smooth'}</strong>
          <span>{t?.artist}</span>
        </div>
      </header>
      <div className="l1-lyrics">
        <Lyrics p={p} anchor={0.2} record={hideControls} />
      </div>
      <div className={`ctrl-wrap ${hideControls ? 'off' : ''}`}>
        <Controls p={p} />
      </div>
    </div>
  );
}

/** LAYOUT 02 — "Attention": escuro, capa e controlos à esquerda, letras à direita. */
export function Layout2({ p, palette, hideControls, fill }: Props) {
  const t = p.current;
  return (
    <div className={`frame l2 ${fill ? 'fill' : ''}`} style={{ '--ar': RATIO[2] } as CSSProperties}>
      <SmartBackground palette={palette} variant={2} />
      <section className="l2-left">
        <Cover src={t?.cover ?? null} className="l2-cover" />
        <div className="l2-meta">
          <strong>{t?.title ?? 'Sound Smooth'}</strong>
          <span>{t?.artist}</span>
        </div>
        <div className={`ctrl-wrap ${hideControls ? 'off' : ''}`}>
          <Controls p={p} />
        </div>
      </section>
      <section className="l2-right">
        <Lyrics p={p} anchor={0.3} record={hideControls} />
      </section>
    </div>
  );
}
