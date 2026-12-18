import test from 'node:test';
import assert from 'node:assert/strict';
import { ES_ACCENT, ES_MAX_WORDS, ES_PANEL, buildStarScenes, drawEditStar, panelRect, sceneAlpha, starSceneAt, wordState } from '../src/lib/editStar';
import { withWordTimings } from '../src/lib/wordSync';
import { prefsForRead, prefsForWrite, sanitizePrefs } from '../shared/accounts';
import { BUILTIN_PRESETS, DEFAULT_TYPO, PREMIUM_EFFECTS, isEffect, isEditStar, isPremiumEffect, isStageEffect, presetAllowed, restrictStyle, sanitizePresets, type StylePreset } from '../shared/style';
import { DEFAULT_PLANS } from '../shared/entitlements';
import type { LyricLine } from '../src/types';

const FREE = DEFAULT_PLANS.free.features;
const VIP = DEFAULT_PLANS.vip.features;
const FONTS = ['anton', 'lato', 'playfair'];
const L = (time: number, text: string): LyricLine => ({ time, text });
const SRC = [L(1, 'in the quiet'), L(4, 'we found a little light'), L(-1, 'sem tempo'), L(7, ''), L(8, 'one two three four five six seven eight'), L(12, 'stay')];
const scenes = () => buildStarScenes(withWordTimings(SRC, true));

test('cenas: uma por frase, linhas longas dividem-se (máx. 6 palavras), sem tempo/vazias ignoradas', () => {
  const s = scenes();
  assert.deepEqual(s.map((x) => x.words.map((w) => w.text).join(' ')), ['in the quiet', 'we found a little light', 'one two three four', 'five six seven eight', 'stay']);
  assert.ok(s.every((x) => x.words.length <= ES_MAX_WORDS));
  assert.deepEqual(s.map((x) => x.idx), [0, 1, 2, 3, 4]);
  assert.deepEqual(buildStarScenes([]), []);
});

test('cenas: alternam vermelho/preto e a forma alterna estrela/círculo nas vermelhas', () => {
  const s = scenes();
  assert.deepEqual(s.map((x) => x.red), [true, false, true, false, true]);
  assert.deepEqual(s.filter((x) => x.red).map((x) => x.shape), ['star', 'circle', 'star']);
});

test('cenas: janelas de crescimento/saída são coerentes e monótonas', () => {
  const s = scenes();
  for (let i = 0; i < s.length; i++) {
    const x = s[i];
    assert.ok(x.growStart < x.growEnd && x.growEnd <= x.words[0].start + 1e-9, `grow ${i}`);
    assert.ok(x.outStart < x.outEnd, `out ${i}`);
    if (i) assert.ok(x.growStart >= s[i - 1].growStart);
  }
});

test('starSceneAt / sceneAlpha / wordState', () => {
  const s = scenes();
  assert.equal(starSceneAt(s, 0), null);
  assert.equal(starSceneAt(s, s[1].growStart + 0.01)?.idx, 1);
  assert.equal(sceneAlpha(s[0], s[0].growEnd), 1);
  assert.equal(sceneAlpha(s[0], s[0].outEnd + 1), 0);
  const w = s[0].words[0];
  assert.equal(wordState(0, w, w.start - 0.5).alpha, 0);
  assert.equal(wordState(0, w, w.start + 5).alpha, 1);
  assert.equal(wordState(0, w, w.start + 5).rise, 0);
  assert.deepEqual(wordState(2, w, w.start + 1), wordState(2, w, w.start + 1));
  assert.ok(Math.abs(wordState(1, w, w.start + 1).wave) <= 0.035 + 1e-9);
});

test('painel: 16:9 centrado em retrato e quadro inteiro em paisagem', () => {
  const p = panelRect(720, 1280);
  assert.equal(p.w, 720); assert.ok(Math.abs(p.h - 405) < 1); assert.ok(Math.abs(p.y - (1280 - p.h) / 2) < 1);
  const l = panelRect(1280, 720);
  assert.deepEqual([l.x, l.y, l.w, l.h], [0, 0, 1280, 720]);
});

function fakeCtx() {
  const ops: string[] = [];
  let font = '', fill = '';
  const ctx = new Proxy({}, {
    get(_t, k: string) {
      if (k === 'measureText') return (s: string) => ({ width: [...s].length * (parseFloat(font.match(/([\d.]+)px/)?.[1] ?? '10') * 0.5), actualBoundingBoxAscent: 10 });
      if (k === 'font') return font;
      if (k === 'fillStyle') return fill;
      return (...a: unknown[]) => { ops.push(`${k}(${a.map((x) => (typeof x === 'number' ? Math.round(x * 100) / 100 : String(x))).join(',')})`); };
    },
    set(_t, k: string, v: string) { if (k === 'font') font = v; if (k === 'fillStyle') { fill = v; ops.push(`fillStyle=${v}`); } return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, ops };
}
const OPTS = { font: 'Playfair Display', typo: DEFAULT_TYPO, title: 'T', artist: 'A' };
const run = (t: number, sc = scenes()) => { const f = fakeCtx(); drawEditStar(f.ctx, 720, 1280, t, sc, OPTS); return f.ops; };

test('desenho: determinístico, muda no tempo, usa a cor do painel e o texto aparece só depois do painel', () => {
  assert.deepEqual(run(2.2), run(2.2));
  assert.notDeepEqual(run(1.3), run(2.2));
  const s = scenes();
  assert.ok(run(s[0].growEnd + 0.1).includes(`fillStyle=${ES_PANEL}`));
  const texts = (t: number) => run(t).filter((o) => o.startsWith('fillText(')).length;
  assert.equal(texts(0.2), 0);
  assert.ok(texts(s[0].words[2].end + 0.3) >= 3);
});

test('desenho: palavra de destaque vermelha só em cenas pretas com ≥4 palavras; nunca rebenta sem letra', () => {
  const s = scenes();
  const ops = run(s[1].words[4].start + 0.4);
  assert.ok(ops.includes(`fillStyle=${ES_ACCENT}`));
  const f = fakeCtx();
  assert.doesNotThrow(() => drawEditStar(f.ctx, 720, 1280, 3, [], OPTS));
  assert.doesNotThrow(() => drawEditStar(f.ctx, 1280, 720, 3, s, OPTS));
});

/* ---- permissões ---- */
test('FREE nunca fica com o efeito: restrictStyle volta a Soft; VIP mantém', () => {
  assert.ok(isEffect('editstar') && isPremiumEffect('editstar') && isEditStar('editstar') && isStageEffect('editstar'));
  assert.ok(PREMIUM_EFFECTS.includes('editstar'));
  const s = { layout: 1 as const, effect: 'editstar' as const, typo: DEFAULT_TYPO };
  assert.equal(restrictStyle(s, FREE).effect, 'soft');
  assert.equal(restrictStyle(s, VIP).effect, 'editstar');
  for (const e of ['normal', 'soft', 'fluid'] as const) assert.equal(restrictStyle({ ...s, effect: e }, FREE).effect, e);
});

test('presets com Edit Star só se aplicam com VIP', () => {
  const p: StylePreset = { id: 'es', name: 'ES', layout: 1, effect: 'editstar', bg: 'cover', font: 'playfair', typo: DEFAULT_TYPO };
  assert.equal(presetAllowed(p, FREE), false);
  assert.equal(presetAllowed(p, VIP), true);
  assert.equal(sanitizePresets([p], FONTS).length, 1);
  for (const b of BUILTIN_PRESETS) assert.notEqual(b.effect, 'editstar');
});

test('servidor: preferências de FREE não gravam nem devolvem Edit Star', () => {
  const stored = sanitizePrefs({ lyricEffect: 'editstar', lyricFont: 'lato' }, FONTS);
  assert.equal(stored.lyricEffect, 'editstar');
  assert.equal(prefsForRead(stored, FREE).lyricEffect, undefined);
  assert.equal(prefsForRead(stored, VIP).lyricEffect, 'editstar');
  const incoming = sanitizePrefs({ lyricEffect: 'editstar' }, FONTS);
  assert.equal(prefsForWrite({}, incoming, FREE).lyricEffect, undefined);
  assert.equal(prefsForWrite({}, incoming, VIP).lyricEffect, 'editstar');
});
