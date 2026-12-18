import { useContext, useEffect, useMemo, useRef } from 'react';
import type { Player } from '../usePlayer';
import { TypoContext } from '../lib/styleContext';
import { buildScenes, drawEditLetter } from '../lib/editLetter';
import { withWordTimings } from '../lib/wordSync';

/**
 * Pré-visualização do Edit Letter: um canvas a ecrã inteiro que usa EXATAMENTE a mesma função de desenho da exportação MP4
 * (src/lib/editLetter.ts). Lê o relógio do áudio a cada imagem (o estado `time` do player só muda ~4×/s).
 */
export function EditLetterStage({ p }: { p: Player }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const typo = useContext(TypoContext);
  const t = p.current;
  const lines = useMemo(() => (t?.synced ? withWordTimings(t.lyrics, true) : []), [t?.id, t?.synced, t?.lyrics]); // eslint-disable-line react-hooks/exhaustive-deps
  const scenes = useMemo(() => buildScenes(lines), [lines]);
  const live = useRef({ scenes, typo, title: t?.title ?? '', artist: t?.artist ?? '', offset: t?.offset ?? 0 });
  live.current = { scenes, typo, title: t?.title ?? '', artist: t?.artist ?? '', offset: t?.offset ?? 0 };

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let alive = true;
    let lastKey = '';
    const draw = (force: boolean) => {
      const box = cv.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(2, Math.round(box.width * dpr)), h = Math.max(2, Math.round(box.height * dpr));
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; force = true; }
      const L = live.current;
      const now = p.audio.currentTime + L.offset;
      const key = `${now.toFixed(3)}|${w}x${h}|${L.typo.size},${L.typo.spacing},${L.typo.lineHeight},${L.typo.upper}|${L.scenes.length}`;
      if (!force && key === lastKey && p.audio.paused) return;
      lastKey = key;
      const font = getComputedStyle(document.documentElement).getPropertyValue('--lyric-font').trim() || 'Anton, system-ui, sans-serif';
      drawEditLetter(ctx, w, h, now, L.scenes, { font, typo: L.typo, title: L.title, artist: L.artist });
    };
    const loop = () => { if (!alive) return; draw(false); raf = requestAnimationFrame(loop); };
    loop();
    // quando a fonte acaba de carregar, redesenha
    void document.fonts?.ready.then(() => { if (alive) draw(true); });
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, [p.audio]);

  return <canvas ref={ref} className="el-stage" aria-label="Edit Letter" role="img" />;
}
