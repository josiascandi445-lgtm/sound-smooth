import test from 'node:test';
import assert from 'node:assert/strict';
import { SM_ENTER, SM_EXIT, SM_MAX_WORDS, SM_TEXT, buildMoveScenes, drawSmartMove, hash01, moveSceneAt, paletteAt, placeWords, wordPose } from '../src/lib/smartMove';
import { withWordTimings } from '../src/lib/wordSync';
import { prefsForRead, prefsForWrite, sanitizePrefs } from '../shared/accounts';
import { BUILTIN_PRESETS, DEFAULT_TYPO, PREMIUM_EFFECTS, isEffect, isPremiumEffect, isSmartMove, isStageEffect, presetAllowed, restrictStyle, type StylePreset } from '../shared/style';
import { DEFAULT_PLANS } from '../shared/entitlements';
import type { LyricLine } from '../src/types';

const FREE = DEFAULT_PLANS.free.features;
const VIP = DEFAULT_PLANS.vip.features;
const FONTS = ['anton', 'lato', 'montserrat'];
const L = (time: number, text: string): LyricLine => ({ time, text });
const SRC = [L(1, 'o vento leva'), L(3, 'tudo o que eu sentia'), L(-1, 'sem tempo'), L(5, ''), L(6, 'a cidade inteira'), L(8, 'um dois três quatro cinco seis sete oito'), L(11, 'nunca mais'), L(13, 'vou voar'), L(15, 'bem alto')];
const scenes = () => buildMoveScenes(withWordTimings(SRC, true));

test('cenas: uma por frase, linhas longas dividem-se, sem tempo/vazias ignoradas, tempos coerentes', () => {
  const s = scenes();
  assert.equal(s.length, 8);
  assert.ok(s.every((x) => x.words.length <= SM_MAX_WORDS));
  s.forEach((x, i) => { assert.equal(x.idx, i); assert.ok(x.end > x.start); if (i) assert.ok(x.start >= s[i - 1].start); });
  assert.deepEqual(buildMoveScenes([]), []);
});

test('cenário muda por secções de 3 cenas (noite, laranja, céu) e a palavra de destaque é a mais longa', () => {
  const s = scenes();
  assert.deepEqual(s.map((x) => x.palette), ['night', 'night', 'night', 'orange', 'orange', 'orange', 'sky', 'sky']);
  assert.equal(s[1].words[s[1].accent].text, 'sentia');
  assert.equal(s[6].accent, -1);
  assert.equal(paletteAt(s, 0), 'night');
  assert.equal(paletteAt(s, s[3].start + 0.01), 'orange');
  assert.equal(paletteAt(s, 999), 'sky');
  assert.equal(moveSceneAt(s, 0.1), null);
  assert.equal(moveSceneAt(s, s[2].start + 0.1)?.idx, 2);
});

test('pose: invisível antes, voa de fora ao entrar, assenta, e sai a voar; determinística', () => {
  const [sc] = scenes();
  const w = sc.words[0];
  assert.equal(wordPose(w, sc.end, w.start - 0.1).alpha, 0);
  const a = wordPose(w, sc.end, w.start + 0.05);
  assert.ok(a.scale > 1.3 && Math.hypot(a.ox, a.oy) > 0.3 && a.trail > 0.7);
  const m = wordPose(w, sc.end, w.start + SM_ENTER + 0.01);
  assert.ok(Math.abs(m.scale - 1) < 1e-6 && m.ox === 0 && m.alpha === 1 && m.rot === 0);
  const x = wordPose(w, sc.end, sc.end - 0.02);
  assert.ok(x.alpha < 0.2 && x.scale > 1.3);
  assert.deepEqual(wordPose(w, sc.end, w.start + 0.1), wordPose(w, sc.end, w.start + 0.1));
  assert.equal(hash01(3, 4, 5), hash01(3, 4, 5));
  assert.ok(SM_EXIT > 0);
});

function fakeCtx() {
  const ops: string[] = [];
  let font = '', fill = '';
  const g = { addColorStop() {} };
  const ctx = new Proxy({}, {
    get(_t, k: string) {
      if (k === 'measureText') return (s: string) => ({ width: [...s].length * (parseFloat(font.match(/([\d.]+)px/)?.[1] ?? '10') * 0.6) });
      if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => g;
      if (k === 'font') return font;
      if (k === 'fillStyle') return fill;
      return (...a: unknown[]) => { ops.push(`${k}(${a.map((x) => (typeof x === 'number' ? Math.round(x * 100) / 100 : String(x))).join(',')})`); };
    },
    set(_t, k: string, v: string) { if (k === 'font') font = v; if (k === 'fillStyle' && typeof v === 'string') { fill = v; ops.push(`fillStyle=${v}`); } return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, ops };
}
const OPTS = { font: 'Montserrat', typo: DEFAULT_TYPO, title: 'T', artist: 'A' };
const run = (t: number, W = 720, H = 1280, sc = scenes()) => { const f = fakeCtx(); drawSmartMove(f.ctx, W, H, t, sc, OPTS); return f.ops; };

test('layout: todas as palavras ficam dentro do quadro, em qualquer formato', () => {
  for (const [W, H] of [[720, 1280], [1280, 720], [720, 740]]) {
    const f = fakeCtx();
    for (const s of scenes()) {
      for (const p of placeWords(f.ctx, s, W, H, 'Montserrat', 100)) {
        assert.ok(p.x > 0 && p.x < W && p.y > 0 && p.y < H, `${W}x${H} ${p.w.text}`);
      }
    }
  }
});

test('desenho: determinístico; cor do texto segue o cenário; palavras só depois de iniciadas; nunca rebenta', () => {
  const s = scenes();
  assert.deepEqual(run(3.5), run(3.5));
  assert.ok(run(s[1].start + 0.6).includes(`fillStyle=${SM_TEXT.night}`));
  assert.ok(run(s[4].start + 0.6).includes(`fillStyle=${SM_TEXT.orange}`));
  assert.ok(run(s[7].start + 0.6).includes(`fillStyle=${SM_TEXT.sky}`));
  assert.equal(run(0.2).filter((o) => o.startsWith('fillText(')).length, 0);
  assert.ok(run(s[1].start + 0.6).filter((o) => o.startsWith('fillText(')).length >= 1);
  assert.doesNotThrow(() => run(1, 720, 1280, []));
  assert.ok(run(1, 720, 1280, []).some((o) => o.startsWith('fillText(T')));
  assert.doesNotThrow(() => run(7, 1280, 720));
});

test('permissões: FREE volta a Soft; VIP mantém; presets e preferências do servidor', () => {
  assert.ok(isEffect('smartmove') && isPremiumEffect('smartmove') && isSmartMove('smartmove') && isStageEffect('smartmove'));
  assert.ok(PREMIUM_EFFECTS.includes('smartmove'));
  const s = { layout: 1 as const, effect: 'smartmove' as const, typo: DEFAULT_TYPO };
  assert.equal(restrictStyle(s, FREE).effect, 'soft');
  assert.equal(restrictStyle(s, VIP).effect, 'smartmove');
  const p: StylePreset = { id: 'sm', name: 'SM', layout: 1, effect: 'smartmove', bg: 'cover', font: 'montserrat', typo: DEFAULT_TYPO };
  assert.equal(presetAllowed(p, FREE), false);
  assert.equal(presetAllowed(p, VIP), true);
  for (const b of BUILTIN_PRESETS) assert.notEqual(b.effect, 'smartmove');
  const stored = sanitizePrefs({ lyricEffect: 'smartmove', lyricFont: 'lato' }, FONTS);
  assert.equal(stored.lyricEffect, 'smartmove');
  assert.equal(prefsForRead(stored, FREE).lyricEffect, undefined);
  assert.equal(prefsForRead(stored, VIP).lyricEffect, 'smartmove');
  assert.equal(prefsForWrite({}, stored, FREE).lyricEffect, undefined);
  assert.equal(prefsForWrite({}, stored, VIP).lyricEffect, 'smartmove');
});
