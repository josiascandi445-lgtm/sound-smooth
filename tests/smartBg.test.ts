import test from 'node:test';
import assert from 'node:assert/strict';
import { SB_INK, buildSmartScenes, drawSmartBg, layoutWords, paperColor, paperFlicker, smartSceneAt } from '../src/lib/smartBg';
import { withWordTimings } from '../src/lib/wordSync';
import { prefsForRead, prefsForWrite, sanitizePrefs } from '../shared/accounts';
import { BUILTIN_PRESETS, DEFAULT_TYPO, PREMIUM_EFFECTS, isEffect, isPremiumEffect, isSmartBg, isStageEffect, presetAllowed, restrictStyle, type StylePreset } from '../shared/style';
import { DEFAULT_PLANS } from '../shared/entitlements';
import type { LyricLine } from '../src/types';

const FREE = DEFAULT_PLANS.free.features;
const VIP = DEFAULT_PLANS.vip.features;
const FONTS = ['anton', 'lato', 'montserrat'];
const L = (time: number, text: string): LyricLine => ({ time, text });
const SRC = [L(1, 'luz'), L(3, 'a cidade, acorda!'), L(-1, 'sem tempo'), L(5, ''), L(6, 'sem pressa nenhuma'), L(8, 'vou seguir'), L(10, 'ninguém me para'), L(12, 'hoje')];
const scenes = () => buildSmartScenes(withWordTimings(SRC, true));

test('cenas: uma por linha, MAIÚSCULAS sem pontuação, ignora linhas sem tempo/texto', () => {
  const s = scenes();
  assert.deepEqual(s.map((x) => x.words.map((w) => w.text).join(' ')), ['LUZ', 'A CIDADE ACORDA', 'SEM PRESSA NENHUMA', 'VOU SEGUIR', 'NINGUÉM ME PARA', 'HOJE']);
  assert.deepEqual(s.map((x) => x.idx), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(buildSmartScenes([]), []);
});

test('fundo inteligente: palavra sozinha é clara; pelo menos uma clara de 4 em 4 cenas (frases curtas); resto preto', () => {
  const s = scenes();
  assert.deepEqual(s.map((x) => x.light), [true, false, false, false, true, true]);
  assert.ok(s.every((x) => (x.light && x.words.length >= 2) === (x.keyword !== null)));
  assert.equal(s[4].keyword, 'NINGUÉM');
});

test('cenas: tempos coerentes, fim limitado pelo início da seguinte, cortes secos', () => {
  const s = scenes();
  s.forEach((x, i) => { assert.ok(x.end > x.start); if (i) assert.ok(x.start >= s[i - 1].end - 1e-9); });
  assert.equal(smartSceneAt(s, 0.2), null);
  assert.equal(smartSceneAt(s, s[1].start + 0.01)?.idx, 1);
  assert.equal(smartSceneAt(s, s[0].end + 0.01), null);
});

test('papel: cintilação determinística e limitada', () => {
  assert.equal(paperFlicker(1.234), paperFlicker(1.234));
  for (let t = 0; t < 5; t += 0.037) assert.ok(Math.abs(paperFlicker(t)) <= 1);
  assert.equal(paperColor(2), paperColor(2));
});

test('layout: uma linha se couber, senão empilha', () => {
  const m = (s: string) => s.length * 10;
  assert.deepEqual(layoutWords(['A', 'B'], m, 100), ['A B']);
  assert.ok(layoutWords(['LOTADO', 'DE', 'POBRES', 'MUITO'], m, 100).length > 1);
  assert.deepEqual(layoutWords(['SÓ'], m, 5), ['SÓ']);
});

function fakeCtx() {
  const ops: string[] = [];
  let font = '', fill = '';
  const ctx = new Proxy({}, {
    get(_t, k: string) {
      if (k === 'measureText') return (s: string) => ({ width: [...s].length * (parseFloat(font.match(/([\d.]+)px/)?.[1] ?? '10') * 0.6) });
      if (k === 'font') return font;
      if (k === 'fillStyle') return fill;
      return (...a: unknown[]) => { ops.push(`${k}(${a.map((x) => (typeof x === 'number' ? Math.round(x * 100) / 100 : String(x))).join(',')})`); };
    },
    set(_t, k: string, v: string) { if (k === 'font') font = v; if (k === 'fillStyle') { fill = v; ops.push(`fillStyle=${v}`); } return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, ops };
}
const OPTS = { font: 'Montserrat', typo: DEFAULT_TYPO, title: 'T', artist: 'A' };
const run = (t: number, W = 720, H = 1280, sc = scenes()) => { const f = fakeCtx(); drawSmartBg(f.ctx, W, H, t, sc, OPTS); return f.ops; };

test('desenho: determinístico; texto branco no preto e preto no papel; contorno só em cenas claras com várias palavras', () => {
  const s = scenes();
  assert.deepEqual(run(3.5), run(3.5));
  assert.ok(run(s[1].words[2].start + 0.2).includes('fillStyle=#FFFFFF'));
  const light = run(s[0].start + 0.2);
  assert.ok(light.includes(`fillStyle=${SB_INK}`) && light.some((o) => o.startsWith('fillRect(0,') && o.includes('1280') === false));
  assert.equal(light.filter((o) => o.startsWith('strokeText(')).length, 0);
  assert.ok(run(s[4].start + 0.6).filter((o) => o.startsWith('strokeText(')).length === 1);
  assert.equal(run(s[1].start + 0.3).filter((o) => o.startsWith('strokeText(')).length, 0);
});

test('desenho: sem letra mostra título; nunca rebenta em paisagem/quadrado', () => {
  assert.doesNotThrow(() => run(1, 720, 1280, []));
  assert.ok(run(1, 720, 1280, []).some((o) => o.startsWith('fillText(T')));
  assert.doesNotThrow(() => run(6.5, 1280, 720));
  assert.doesNotThrow(() => run(6.5, 720, 740));
});

test('permissões: FREE volta a Soft; VIP mantém; presets e preferências do servidor', () => {
  assert.ok(isEffect('smartbg') && isPremiumEffect('smartbg') && isSmartBg('smartbg') && isStageEffect('smartbg'));
  assert.ok(PREMIUM_EFFECTS.includes('smartbg'));
  const s = { layout: 1 as const, effect: 'smartbg' as const, typo: DEFAULT_TYPO };
  assert.equal(restrictStyle(s, FREE).effect, 'soft');
  assert.equal(restrictStyle(s, VIP).effect, 'smartbg');
  const p: StylePreset = { id: 'sb', name: 'SB', layout: 1, effect: 'smartbg', bg: 'cover', font: 'montserrat', typo: DEFAULT_TYPO };
  assert.equal(presetAllowed(p, FREE), false);
  assert.equal(presetAllowed(p, VIP), true);
  for (const b of BUILTIN_PRESETS) assert.notEqual(b.effect, 'smartbg');
  const stored = sanitizePrefs({ lyricEffect: 'smartbg', lyricFont: 'lato' }, FONTS);
  assert.equal(stored.lyricEffect, 'smartbg');
  assert.equal(prefsForRead(stored, FREE).lyricEffect, undefined);
  assert.equal(prefsForRead(stored, VIP).lyricEffect, 'smartbg');
  assert.equal(prefsForWrite({}, stored, FREE).lyricEffect, undefined);
  assert.equal(prefsForWrite({}, stored, VIP).lyricEffect, 'smartbg');
});
