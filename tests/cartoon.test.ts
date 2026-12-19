import test from 'node:test';
import assert from 'node:assert/strict';
import { ANCHORS, CT_MAX_WORDS, blinking, buildCartoonScenes, cartoonSceneAt, drawCartoon, kick, mouthOpen, mouthShape, textAlpha } from '../src/lib/cartoon';
import { withWordTimings } from '../src/lib/wordSync';
import { prefsForRead, prefsForWrite, sanitizePrefs } from '../shared/accounts';
import { BUILTIN_PRESETS, DEFAULT_TYPO, PREMIUM_EFFECTS, isCartoon, isEffect, isPremiumEffect, isStageEffect, presetAllowed, restrictStyle, type StylePreset } from '../shared/style';
import { DEFAULT_PLANS } from '../shared/entitlements';
import type { LyricLine } from '../src/types';

const FREE = DEFAULT_PLANS.free.features;
const VIP = DEFAULT_PLANS.vip.features;
const FONTS = ['anton', 'lato', 'patrick'];
const L = (time: number, text: string): LyricLine => ({ time, text });
const SRC = [L(1, 'oi'), L(3, 'hoje eu vou cantar'), L(-1, 'sem tempo'), L(5, ''), L(6, 'um dois três quatro cinco seis sete oito nove'), L(9, 'tchau')];
const scenes = () => buildCartoonScenes(withWordTimings(SRC, true));

test('cenas: uma por frase, linhas longas dividem-se, sem tempo/vazias ignoradas, âncoras válidas e diferentes em cenas seguidas', () => {
  const s = scenes();
  assert.equal(s.length, 5);
  assert.ok(s.every((x) => x.words.length <= CT_MAX_WORDS));
  s.forEach((x, i) => {
    assert.equal(x.idx, i); assert.ok(x.end > x.start);
    assert.ok(ANCHORS.some(([a, b]) => a === x.hx && b === x.hy));
    if (i) { assert.ok(x.start >= s[i - 1].start); assert.ok(x.hx !== s[i - 1].hx || x.hy !== s[i - 1].hy); }
  });
  assert.deepEqual(buildCartoonScenes([]), []);
});

test('cena atual: a cabeça fica sempre na última; o texto desvanece no fim', () => {
  const s = scenes();
  assert.equal(cartoonSceneAt(s, 0.1), null);
  assert.equal(cartoonSceneAt(s, s[1].start + 0.01)?.idx, 1);
  assert.equal(cartoonSceneAt(s, 999)?.idx, 4);
  assert.equal(textAlpha(s[0], s[0].start - 0.1), 0);
  assert.equal(textAlpha(s[0], s[0].start + 0.1), 1);
  assert.equal(textAlpha(s[0], s[0].end), 0);
});

test('boca: abre enquanto a palavra é cantada, quase fechada fora; a energia aumenta a abertura', () => {
  const s = scenes();
  const w = s[1].words[1];
  const sing = Array.from({ length: 20 }, (_, i) => mouthOpen(s[1], w.start + 0.01 + i * 0.01, 0.5));
  assert.ok(Math.max(...sing) > 0.3);
  assert.ok(mouthOpen(s[1], s[1].end + 0.5, 0) < 0.14);
  const lo = mouthOpen(s[1], w.start + 0.05, 0), hi = mouthOpen(s[1], w.start + 0.05, 1);
  assert.ok(hi >= lo);
  assert.ok(mouthOpen(null, 1, 1) < 0.14);
  assert.ok([0, 1, 2].includes(mouthShape(s[1], w.start)));
  assert.equal(mouthShape(null, 0), 2);
});

test('olhos e mãos: pisca de forma periódica e determinística; impulso decai depois de cada palavra', () => {
  assert.equal(blinking(0.05), true);
  assert.equal(blinking(1.0), false);
  assert.equal(blinking(2.7 + 0.05), true);
  const s = scenes();
  const w = s[1].words[0];
  assert.ok(kick(s[1], w.start + 0.001) > 0.95);
  assert.ok(kick(s[1], w.start + 1) < 0.01 || s[1].words.some((x) => x.start > w.start && x.start < w.start + 1));
  assert.equal(kick(null, 1), 0);
});

function fakeCtx() {
  const ops: string[] = [];
  let font = '';
  const g = { addColorStop() {} };
  const ctx = new Proxy({}, {
    get(_t, k: string) {
      if (k === 'measureText') return (s: string) => ({ width: [...s].length * (parseFloat(font.match(/([\d.]+)px/)?.[1] ?? '10') * 0.5) });
      if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => g;
      if (k === 'font') return font;
      return (...a: unknown[]) => { ops.push(`${k}(${a.map((x) => (typeof x === 'number' ? Math.round(x * 100) / 100 : String(x))).join(',')})`); };
    },
    set(_t, k: string, v: string) { if (k === 'font') font = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, ops };
}
const OPTS = { font: 'Patrick Hand', typo: DEFAULT_TYPO, title: 'Titulo', artist: 'Artista' };
const run = (t: number, energy = 0.5, W = 720, H = 1280, sc = scenes()) => { const f = fakeCtx(); drawCartoon(f.ctx, W, H, t, sc, { ...OPTS, energy }); return f.ops; };
const texts = (ops: string[]) => ops.filter((o) => o.startsWith('fillText(')).map((o) => o.split(',')[0].slice(9));

test('desenho: determinístico; só escreve as palavras já cantadas; a energia muda o desenho', () => {
  const s = scenes();
  assert.deepEqual(run(3.4), run(3.4));
  assert.notDeepEqual(run(3.4, 0), run(3.4, 1));
  const t = s[1].words[1].start + 0.3;
  const tx = texts(run(t)).map((x) => x.toLowerCase());
  assert.ok(tx.includes('hoje') && tx.includes('eu'));
  assert.ok(!tx.includes('cantar'));
  assert.equal(texts(run(0.2)).length, 0);
});

test('desenho: nunca rebenta (sem letra, paisagem, quadrado) e desenha a cabeça com a boca', () => {
  assert.doesNotThrow(() => run(1, 0.5, 720, 1280, []));
  assert.ok(texts(run(1, 0.5, 720, 1280, [])).includes('Titulo'));
  assert.doesNotThrow(() => run(3.4, 0.5, 1280, 720));
  assert.doesNotThrow(() => run(3.4, 0.5, 720, 740));
  assert.ok(run(3.3).some((o) => o.startsWith('ellipse(')));
});

test('permissões: FREE volta a Soft; VIP mantém; presets e preferências do servidor', () => {
  assert.ok(isEffect('cartoon') && isPremiumEffect('cartoon') && isCartoon('cartoon') && isStageEffect('cartoon'));
  assert.ok(PREMIUM_EFFECTS.includes('cartoon'));
  const s = { layout: 1 as const, effect: 'cartoon' as const, typo: DEFAULT_TYPO };
  assert.equal(restrictStyle(s, FREE).effect, 'soft');
  assert.equal(restrictStyle(s, VIP).effect, 'cartoon');
  const p: StylePreset = { id: 'ct', name: 'CT', layout: 1, effect: 'cartoon', bg: 'cover', font: 'patrick', typo: DEFAULT_TYPO };
  assert.equal(presetAllowed(p, FREE), false);
  assert.equal(presetAllowed(p, VIP), true);
  for (const b of BUILTIN_PRESETS) assert.notEqual(b.effect, 'cartoon');
  const stored = sanitizePrefs({ lyricEffect: 'cartoon', lyricFont: 'lato' }, FONTS);
  assert.equal(stored.lyricEffect, 'cartoon');
  assert.equal(prefsForRead(stored, FREE).lyricEffect, undefined);
  assert.equal(prefsForRead(stored, VIP).lyricEffect, 'cartoon');
  assert.equal(prefsForWrite({}, stored, FREE).lyricEffect, undefined);
  assert.equal(prefsForWrite({}, stored, VIP).lyricEffect, 'cartoon');
});
