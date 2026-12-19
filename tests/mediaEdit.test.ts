import test from 'node:test';
import assert from 'node:assert/strict';
import { ME_HOLD, buildMediaWords, drawMediaEdit, mediaWordAt, popScale } from '../src/lib/mediaEdit';
import { withWordTimings } from '../src/lib/wordSync';
import { prefsForRead, prefsForWrite, sanitizePrefs } from '../shared/accounts';
import { BUILTIN_PRESETS, DEFAULT_TYPO, PREMIUM_EFFECTS, isEffect, isMediaEdit, isPremiumEffect, isStageEffect, presetAllowed, restrictStyle, type StylePreset } from '../shared/style';
import { DEFAULT_PLANS } from '../shared/entitlements';
import type { LyricLine } from '../src/types';

const FREE = DEFAULT_PLANS.free.features;
const VIP = DEFAULT_PLANS.vip.features;
const FONTS = ['anton', 'lato', 'montserrat'];
const L = (time: number, text: string): LyricLine => ({ time, text });
const SRC = [L(1, 'o vento leva'), L(3, 'tudo o que'), L(-1, 'sem tempo'), L(5, ''), L(6, 'nunca mais')];
const words = () => buildMediaWords(withWordTimings(SRC, true));

test('palavras: cronológicas, uma por palavra, com linha/total reais; ignora sem tempo/vazias', () => {
  const w = words();
  assert.deepEqual(w.map((x) => x.text), ['o', 'vento', 'leva', 'tudo', 'o', 'que', 'nunca', 'mais']);
  w.forEach((x, i) => { assert.ok(x.end > x.start); if (i) assert.ok(x.start >= w[i - 1].start); });
  assert.deepEqual(w.map((x) => x.line), [0, 0, 0, 1, 1, 1, 2, 2]);
  assert.ok(w.every((x) => x.lines === 3));
  assert.deepEqual(buildMediaWords([]), []);
});

test('mediaWordAt: nada antes da primeira; mantém até ao fim+ME_HOLD; depois nada', () => {
  const w = words();
  assert.equal(mediaWordAt(w, 0.2), null);
  assert.equal(mediaWordAt(w, w[1].start + 0.01)?.word.text, 'vento');
  const last = w[w.length - 1];
  assert.equal(mediaWordAt(w, last.end + ME_HOLD - 0.01)?.word.text, 'mais');
  assert.equal(mediaWordAt(w, last.end + ME_HOLD + 0.01), null);
  assert.equal(mediaWordAt([], 1), null);
});

test('pulo: começa >1 e assenta em 1', () => {
  assert.ok(popScale(5, 5) > 1.03);
  assert.equal(popScale(6, 5), 1);
  assert.equal(popScale(5.5, 5), popScale(5.5, 5));
});

function fakeCtx() {
  const ops: string[] = [];
  let font = '';
  const g = { addColorStop() {} };
  const ctx = new Proxy({}, {
    get(_t, k: string) {
      if (k === 'measureText') return (s: string) => ({ width: [...s].length * (parseFloat(font.match(/([\d.]+)px/)?.[1] ?? '10') * 0.6) });
      if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => g;
      if (k === 'font') return font;
      return (...a: unknown[]) => { ops.push(`${k}(${a.map((x) => (typeof x === 'number' ? Math.round(x * 100) / 100 : String(x))).join(',')})`); };
    },
    set(_t, k: string, v: string) { if (k === 'font') font = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, ops };
}
const OPTS = { font: 'Montserrat', typo: DEFAULT_TYPO, title: 'Titulo', artist: 'Artista' };
const run = (t: number, W = 720, H = 1280, w = words()) => { const f = fakeCtx(); drawMediaEdit(f.ctx, W, H, t, w, OPTS); return f.ops; };

test('desenho: determinístico; mostra a palavra atual, o artista e o contador; só texto da letra + artista', () => {
  const w = words();
  assert.deepEqual(run(3.4), run(3.4));
  const ops = run(w[3].start + 0.5);
  const texts = ops.filter((o) => o.startsWith('fillText(')).map((o) => o.split(',')[0].slice(9));
  assert.ok(texts.includes('tudo') && texts.includes('Artista') && texts.includes('2/3'));
  assert.ok(!texts.some((x) => ['vento', 'nunca'].includes(x)));
  assert.equal(run(0.2).filter((o) => o.startsWith('fillText(')).some((o) => o.startsWith('fillText(o,')), false);
});

test('desenho: nunca rebenta (sem letra, paisagem, quadrado, capa nula)', () => {
  assert.doesNotThrow(() => run(1, 720, 1280, []));
  assert.doesNotThrow(() => run(3.4, 1280, 720));
  assert.doesNotThrow(() => run(3.4, 720, 740));
});

test('permissões: FREE volta a Soft; VIP mantém; presets e preferências do servidor', () => {
  assert.ok(isEffect('mediaedit') && isPremiumEffect('mediaedit') && isMediaEdit('mediaedit') && isStageEffect('mediaedit'));
  assert.ok(PREMIUM_EFFECTS.includes('mediaedit'));
  const s = { layout: 1 as const, effect: 'mediaedit' as const, typo: DEFAULT_TYPO };
  assert.equal(restrictStyle(s, FREE).effect, 'soft');
  assert.equal(restrictStyle(s, VIP).effect, 'mediaedit');
  const p: StylePreset = { id: 'me', name: 'ME', layout: 1, effect: 'mediaedit', bg: 'cover', font: 'montserrat', typo: DEFAULT_TYPO };
  assert.equal(presetAllowed(p, FREE), false);
  assert.equal(presetAllowed(p, VIP), true);
  for (const b of BUILTIN_PRESETS) assert.notEqual(b.effect, 'mediaedit');
  const stored = sanitizePrefs({ lyricEffect: 'mediaedit', lyricFont: 'lato' }, FONTS);
  assert.equal(stored.lyricEffect, 'mediaedit');
  assert.equal(prefsForRead(stored, FREE).lyricEffect, undefined);
  assert.equal(prefsForRead(stored, VIP).lyricEffect, 'mediaedit');
  assert.equal(prefsForWrite({}, stored, FREE).lyricEffect, undefined);
  assert.equal(prefsForWrite({}, stored, VIP).lyricEffect, 'mediaedit');
});
