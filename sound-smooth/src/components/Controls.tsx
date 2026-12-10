import type { CSSProperties } from 'react';
import type { Player } from '../usePlayer';
import {
  IconBack10, IconFwd10, IconMute, IconNext, IconPause, IconPlay, IconPrev, IconVolume,
} from './Icons';

const fmt = (s: number) => {
  if (!Number.isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
};

export function Controls({ p }: { p: Player }) {
  const dur = p.duration || 0;
  const pct = dur ? (p.time / dur) * 100 : 0;
  const hasTrack = Boolean(p.current);
  return (
    <div className="controls">
      <div className="seek">
        <span>{fmt(p.time)}</span>
        <input
          type="range"
          aria-label="Progresso"
          min={0}
          max={dur || 1}
          step={0.1}
          disabled={!hasTrack || !dur}
          value={Math.min(p.time, dur || 1)}
          style={{ '--p': `${pct}%` } as CSSProperties}
          onChange={(e) => p.seek(Number(e.target.value))}
        />
        <span>-{fmt(dur - p.time)}</span>
      </div>
      <div className="transport">
        <button type="button" aria-label="Música anterior" onClick={p.prev} disabled={!hasTrack}><IconPrev /></button>
        <button type="button" aria-label="Retroceder 10 segundos" onClick={() => p.seekBy(-10)} disabled={!hasTrack}><IconBack10 /></button>
        <button type="button" className="play" aria-label={p.playing ? 'Pausa' : 'Reproduzir'} onClick={p.toggle} disabled={!hasTrack}>
          {p.playing ? <IconPause /> : <IconPlay />}
        </button>
        <button type="button" aria-label="Avançar 10 segundos" onClick={() => p.seekBy(10)} disabled={!hasTrack}><IconFwd10 /></button>
        <button type="button" aria-label="Música seguinte" onClick={p.next} disabled={!hasTrack}><IconNext /></button>
      </div>
      <div className="vol">
        <button type="button" aria-label={p.muted ? 'Ativar som' : 'Silenciar'} onClick={p.toggleMute}>
          {p.muted || p.volume === 0 ? <IconMute /> : <IconVolume />}
        </button>
        <input
          type="range"
          aria-label="Volume"
          min={0}
          max={1}
          step={0.01}
          value={p.muted ? 0 : p.volume}
          style={{ '--p': `${(p.muted ? 0 : p.volume) * 100}%` } as CSSProperties}
          onChange={(e) => p.setVolume(Number(e.target.value))}
        />
      </div>
    </div>
  );
}
