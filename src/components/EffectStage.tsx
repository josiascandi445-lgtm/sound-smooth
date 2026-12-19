import { useContext, useEffect, useMemo, useRef } from 'react';
import type { Player } from '../usePlayer';
import { TypoContext, useEffectId } from '../lib/styleContext';
import { buildScenes, drawEditLetter } from '../lib/editLetter';
import { buildStarScenes, drawEditStar } from '../lib/editStar';
import { buildCartoonScenes, drawCartoon, type CartoonScene } from '../lib/cartoon';
import { buildMediaWords, drawMediaEdit, type MediaWord } from '../lib/mediaEdit';
import { buildMoveScenes, drawSmartMove, type MoveScene } from '../lib/smartMove';
import { buildSmartScenes, drawSmartBg, type SmartScene } from '../lib/smartBg';
import { withWordTimings } from '../lib/wordSync';
import type { ELScene } from '../lib/editLetter';
import type { StarScene } from '../lib/editStar';

/**
 * Pré-visualização dos efeitos de quadro inteiro (Edit Letter, Edit Star): um canvas a ecrã inteiro que usa EXATAMENTE a mesma função de desenho da exportação MP4
 * (src/lib/editLetter.ts, src/lib/editStar.ts). Lê o relógio do áudio a cada imagem (o estado `time` do player só muda ~4×/s).
 */
export function EffectStage({ p }: { p: Player }) {
  const fx = useEffectId();
  const ref = useRef<HTMLCanvasElement>(null);
  const typo = useContext(TypoContext);
  const t = p.current;
  const lines = useMemo(() => (t?.synced ? withWordTimings(t.lyrics, true) : []), [t?.id, t?.synced, t?.lyrics]); // eslint-disable-line react-hooks/exhaustive-deps
  const scenes = useMemo(() => (fx === 'cartoon' ? buildCartoonScenes(lines) : fx === 'mediaedit' ? buildMediaWords(lines) : fx === 'smartmove' ? buildMoveScenes(lines) : fx === 'smartbg' ? buildSmartScenes(lines) : fx === 'editstar' ? buildStarScenes(lines) : buildScenes(lines)), [lines, fx]);
  const coverUrl = t?.cover ?? null;
  const coverImg = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    coverImg.current = null;
    if (fx !== 'mediaedit' || !coverUrl) return;
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => { coverImg.current = im; };
    im.src = coverUrl;
  }, [fx, coverUrl]);
  const live = useRef({ fx, scenes, typo, title: t?.title ?? '', artist: t?.artist ?? '', offset: t?.offset ?? 0 });
  live.current = { fx, scenes, typo, title: t?.title ?? '', artist: t?.artist ?? '', offset: t?.offset ?? 0 };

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
      const key = `${now.toFixed(3)}|${w}x${h}|${L.typo.size},${L.typo.spacing},${L.typo.lineHeight},${L.typo.upper}|${L.scenes.length}|${L.fx}|${document.fonts.size}|${coverImg.current ? 1 : 0}`;
      if (!force && key === lastKey && p.audio.paused) return;
      lastKey = key;
      const font = getComputedStyle(document.documentElement).getPropertyValue('--lyric-font').trim() || 'Anton, system-ui, sans-serif';
      const o = { font, typo: L.typo, title: L.title, artist: L.artist };
      if (L.fx === 'cartoon') {
        const en = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--energy')) || 0;
        drawCartoon(ctx, w, h, now, L.scenes as CartoonScene[], { ...o, energy: en });
      } else if (L.fx === 'mediaedit') drawMediaEdit(ctx, w, h, now, L.scenes as MediaWord[], { ...o, cover: coverImg.current });
      else if (L.fx === 'smartmove') drawSmartMove(ctx, w, h, now, L.scenes as MoveScene[], o);
      else if (L.fx === 'smartbg') drawSmartBg(ctx, w, h, now, L.scenes as SmartScene[], o);
      else if (L.fx === 'editstar') drawEditStar(ctx, w, h, now, L.scenes as StarScene[], o);
      else drawEditLetter(ctx, w, h, now, L.scenes as ELScene[], o);
    };
    const loop = () => { if (!alive) return; draw(false); raf = requestAnimationFrame(loop); };
    loop();
    // quando a fonte acaba de carregar, redesenha
    void document.fonts?.ready.then(() => { if (alive) draw(true); });
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, [p.audio]);

  return <canvas ref={ref} className="el-stage" aria-label={fx === 'cartoon' ? 'Cartoon Singing' : fx === 'mediaedit' ? 'Media Edit' : fx === 'smartmove' ? 'Movimento Inteligente' : fx === 'smartbg' ? 'Fundo Inteligente' : fx === 'editstar' ? 'Edit Star' : 'Edit Letter'} role="img" />;
}
