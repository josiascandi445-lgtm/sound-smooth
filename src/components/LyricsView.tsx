import { CSSProperties, Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { LyricLine } from '../types';
import { activeIndex } from '../lib/lrc';

interface Props {
  lines: LyricLine[];
  synced: boolean;
  /** tempo já com o ajuste (offset) aplicado */
  time: number;
  /** posição vertical da linha atual (0..1 da altura) */
  anchor: number;
  /** converte o tempo da linha em tempo real para o seek */
  offset: number;
  onSeek: (t: number) => void;
  empty: string;
}

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

function Words({ text, p }: { text: string; p: number }) {
  const words = text.split(/\s+/).filter(Boolean);
  const total = words.reduce((a, w) => a + w.length + 1, 0);
  let acc = 0;
  return (
    <>
      {words.map((w, i) => {
        const s = acc / total;
        acc += w.length + 1;
        const e = acc / total;
        const wp = clamp((p - s) / (e - s));
        return (
          <Fragment key={i}>
            <span className="w" style={{ '--wp': wp } as CSSProperties}>{w}</span>
            {i < words.length - 1 ? ' ' : ''}
          </Fragment>
        );
      })}
    </>
  );
}

export function LyricsView({ lines, synced, time, anchor, offset, onSeek, empty }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLParagraphElement | null)[]>([]);
  const [shift, setShift] = useState(0);
  const [tick, setTick] = useState(0);
  const [ready, setReady] = useState(false);

  const active = synced ? activeIndex(lines, time) : -1;

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setTick((t) => t + 1));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    const w = wrap.current;
    const el = items.current[Math.max(active, 0)];
    if (!w || !el) return;
    setShift(w.clientHeight * anchor - el.offsetTop);
    if (!ready) requestAnimationFrame(() => setReady(true));
  }, [active, lines, tick, anchor, ready]);

  if (!lines.length) {
    return <div className="lyr-empty">{empty}</div>;
  }

  if (!synced) {
    return (
      <div className="lyr-static">
        {lines.map((l, i) => (
          <p key={i}>{l.text}</p>
        ))}
      </div>
    );
  }

  return (
    <div className="lyr" ref={wrap}>
      <div className={`lyr-track ${ready ? '' : 'instant'}`} style={{ transform: `translateY(${shift}px)` }}>
        {lines.map((line, i) => {
          const d = active < 0 ? i + 1 : i - active;
          const abs = Math.abs(d);
          const isActive = d === 0;
          const o = isActive ? 1 : Math.max(0.07, (d < 0 ? 0.3 : 0.46) - 0.075 * (abs - 1));
          const b = isActive ? 0 : Math.min(0.7 + abs * 1.3, 7);
          const next = lines[i + 1]?.time ?? line.time + 4;
          const dur = Math.min(next - line.time, Math.max(1, line.text.length * 0.07));
          const p = isActive ? clamp((time - line.time) / dur) : 0;
          return (
            <p
              key={i}
              ref={(el) => { items.current[i] = el; }}
              className={`line ${isActive ? 'active' : ''} ${line.text ? '' : 'gap'}`}
              style={{ '--o': o, '--b': `${b}px` } as CSSProperties}
              onClick={() => onSeek(Math.max(0, line.time - offset))}
            >
              {line.text ? (isActive ? <Words text={line.text} p={p} /> : line.text) : '♪'}
            </p>
          );
        })}
      </div>
    </div>
  );
}
