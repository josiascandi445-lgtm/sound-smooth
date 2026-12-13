import type { CSSProperties } from 'react';
import { shade } from '../lib/palette';

/** Fundo multicamadas: base escura + 4 radiais desfocados com as cores da capa, em deriva lenta; a intensidade responde ao áudio (--energy). */
export function SmartBackground({ palette, variant, plain }: { palette: string[]; variant: 1 | 2; plain?: boolean }) {
  const [c1, c2, c3, c4] = palette;
  const style = {
    '--c1': c1,
    '--c2': c2,
    '--c3': c3,
    '--c4': c4,
    '--base': shade(c1, variant === 1 ? 0.42 : 0.16),
  } as CSSProperties;
  return (
    <div className={`bg bg-v${variant}${plain ? ' bg-plain' : ''}`} style={style} aria-hidden="true">
      <i className="blob b1" />
      <i className="blob b2" />
      <i className="blob b3" />
      <i className="blob b4" />
      <div className="bg-shade" />
    </div>
  );
}
