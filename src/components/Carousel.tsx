import { useEffect, useRef, type CSSProperties } from 'react';

export interface CarouselItem { id: string; title: string; subtitle: string; cover: string | null; color: string }

interface Props {
  items: CarouselItem[];
  active: number;
  onSelect: (i: number) => void;
  /** clique/Enter no cartão central */
  onActivate: (i: number) => void;
  playing?: boolean;
  label: string;
}

/**
 * Carrossel "cinema" (VIP): cartões horizontais, o central em destaque (maior e nítido), os vizinhos
 * inclinados e esbatidos, com luz ambiente da cor do cartão ativo. Só transform/opacity (leve em dispositivos modestos);
 * renderiza no máximo 7 cartões. Setas do teclado, arrastar e clicar num cartão lateral para o trazer ao centro.
 */
export function Carousel({ items, active, onSelect, onActivate, playing, label }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; moved: boolean } | null>(null);
  const cur = items[active];

  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);

  const step = (d: number) => onSelect(Math.max(0, Math.min(items.length - 1, active + d)));
  const visible = items.map((it, i) => ({ it, i, o: i - active })).filter((x) => Math.abs(x.o) <= 3);

  return (
    <div
      ref={ref}
      className="cin"
      role="listbox"
      aria-label={label}
      tabIndex={0}
      style={{ '--glow': cur?.color ?? '#8b5cf6' } as CSSProperties}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
        else if (e.key === 'Enter') { e.preventDefault(); onActivate(active); }
      }}
      onPointerDown={(e) => { drag.current = { x: e.clientX, moved: false }; }}
      onPointerMove={(e) => {
        const d = drag.current; if (!d) return;
        const dx = e.clientX - d.x;
        if (Math.abs(dx) > 48) { d.moved = true; d.x = e.clientX; step(dx < 0 ? 1 : -1); }
      }}
      onPointerUp={() => { setTimeout(() => { drag.current = null; }, 0); }}
      onPointerCancel={() => { drag.current = null; }}
    >
      <div className="cin-glow" aria-hidden="true" />
      <div className="cin-track">
        {visible.map(({ it, i, o }) => (
          <button
            key={it.id}
            type="button"
            role="option"
            aria-selected={o === 0}
            tabIndex={-1}
            className={`cin-card ${o === 0 ? 'c' : ''} ${o === 0 && playing ? 'playing' : ''}`}
            style={{ '--o': o, '--abs': Math.abs(o) } as CSSProperties}
            onClick={() => { if (drag.current?.moved) return; if (o === 0) onActivate(i); else onSelect(i); }}
          >
            {it.cover ? <img src={it.cover} alt="" draggable={false} /> : <span className="cin-ph" style={{ background: `linear-gradient(135deg, ${it.color}, #0a0a10)` }}><img src="/logo.png" alt="" draggable={false} /></span>}
            <span className="cin-cap"><b>{it.title}</b><small>{it.subtitle}</small></span>
          </button>
        ))}
      </div>
    </div>
  );
}
