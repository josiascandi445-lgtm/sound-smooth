import test from 'node:test';
import assert from 'node:assert/strict';
import { EL_DARK, EL_EDIT, EL_HOLD, EL_LIGHT, buildScenes, drawEditLetter, letterFx, sceneAt, sceneColors } from '../src/lib/editLetter';
import { withWordTimings } from '../src/lib/wordSync';
import { prefsForRead, prefsForWrite, sanitizePrefs } from '../shared/accounts';
import { BUILTIN_PRESETS, DEFAULT_TYPO, PREMIUM_EFFECTS, isEffect, isEditLetter, isPremiumEffect, presetAllowed, restrictStyle, sanitizePresets, type StylePreset } from '../shared/style';
import { DEFAULT_PLANS } from '../shared/entitlements';
import { FEATURE_CATALOG } from '../shared/features';
import type { LyricLine } from '../src/types';

const FREE = DEFAULT_PLANS.free.features;
const VIP = DEFAULT_PLANS.vip.features;
const FONTS = ['anton', 'lato'];
const L = (time: number, text: string): LyricLine => ({ time, text });
const SRC = [L(1, 'every'), L(2, "don't stop"), L(3, 'every letter finds its place'), L(-1, 'sem tempo'), L(9, ''), L(10, 'loud!')];
const scenes = () => buildScenes(withWordTimings(SRC, true));

test('cenas: linhas curtas viram palavras gigantes (MAIÚSCULAS, sem pontuação), longas uma cena escrita palavra a palavra', () => {
  const s = scenes();
  assert.deepEqual(s.map((x) => (x.kind === 'big' ? x.word : x.words.map((w) => w.text).join(' '))), ['EVERY', "DON'T", 'STOP', 'every letter finds its place', 'LOUD']);
  assert.deepEqual(s.map((x) => x.kind), ['big', 'big', 'big', 'small', 'big']);
  assert.deepEqual(s.map((x) => x.idx), [0, 1, 2, 3, 4]);
});

test('cenas: ordenadas no tempo, ignoram linhas sem tempo ou sem texto e respeitam os tempos por palavra existentes', () => {
  const lines: LyricLine[] = [{ time: 5, text: 'a b c d', words: [
    { text: 'a', start: 5, end: 5.4, quality: 'exact' }, { text: 'b', start: 5.6, end: 6, quality: 'exact' },
    { text: 'c', start: 6.5, end: 7, quality: 'manual' }, { text: 'd', start: 7.2, end: 8, quality: 'exact' },
  ] }, L(1, 'x'), L(-1, 'nada'), L(3, '   ')];
  const s = buildScenes(lines);
  assert.equal(s.length, 2);
  assert.equal(s[0].kind === 'big' && s[0].word, 'X');
  const small = s[1];
  assert.ok(small.kind === 'small');
  assert.deepEqual(small.kind === 'small' && small.words.map((w) => [w.start, w.end]), [[5, 5.4], [5.6, 6], [6.5, 7], [7.2, 8]]);
  assert.deepEqual([small.start, small.end], [5, 8]);
});

test('cenas: sem tempos por palavra distribui dentro da linha (nunca falha) e sem letra devolve []', () => {
  const s = buildScenes([L(10, 'um dois três quatro cinco'), L(14, 'fim')]);
  assert.ok(s[0].kind === 'small' && s[0].words.length === 5);
  assert.ok(s[0].kind === 'small' && s[0].words[0].start === 10 && s[0].words[4].end <= 14.0001);
  assert.deepEqual(buildScenes([]), []);
});

test('sceneAt: corte seco no início de cada cena, permanência limitada e cor estável', () => {
  const s = scenes();
  assert.equal(sceneAt(s, 0.2).scene, null);
  assert.equal(sceneAt(s, 1.0).scene?.idx, 0);
  const second = s[1].start;
  assert.equal(sceneAt(s, second - 0.001).scene?.idx, 0);
  assert.equal(sceneAt(s, second).scene?.idx, 1);
  const last = s[s.length - 1];
  assert.equal(sceneAt(s, last.end + EL_HOLD - 0.01).scene?.idx, last.idx);
  const gone = sceneAt(s, last.end + EL_HOLD + 0.5);
  assert.equal(gone.scene, null);
  assert.equal(gone.idx, last.idx, 'a cor mantém-se quando o texto sai');
});

test('cores: alternam bordô/creme a cada cena, com texto na cor oposta', () => {
  assert.deepEqual(sceneColors(0), { bg: EL_DARK, fg: EL_LIGHT });
  assert.deepEqual(sceneColors(1), { bg: EL_LIGHT, fg: EL_DARK });
  assert.deepEqual(sceneColors(2), sceneColors(0));
});

test('letterFx: invisível antes, "edita-se" durante e fica em repouso depois; determinístico', () => {
  assert.equal(letterFx(-0.01, 7, 2).show, false);
  const mid = letterFx(EL_EDIT * 0.2, 7, 2);
  assert.equal(mid.show, true);
  assert.ok(mid.ghost > 0 && (mid.dx !== 0 || mid.dy !== 0));
  assert.deepEqual(letterFx(EL_EDIT * 0.2, 7, 2), mid);
  const end = letterFx(EL_EDIT * 3, 7, 2);
  assert.deepEqual([end.dx, end.dy, end.ghost, end.show], [0, 0, 0, true]);
});

/* ---- desenho: contexto falso que regista as operações ---- */
function fakeCtx() {
  const ops: string[] = [];
  let font = '', fill = '';
  const ctx = new Proxy({}, {
    get(_t, k: string) {
      if (k === 'measureText') return (s: string) => ({ width: [...s].length * (parseFloat(font.match(/([\d.]+)px/)?.[1] ?? '10') * 0.5), actualBoundingBoxAscent: parseFloat(font.match(/([\d.]+)px/)?.[1] ?? '10') * 0.72 });
      if (k === 'font') return font;
      if (k === 'fillStyle') return fill;
      return (...a: unknown[]) => { ops.push(`${k}(${a.map((x) => (typeof x === 'number' ? Math.round(x * 100) / 100 : String(x))).join(',')})`); };
    },
    set(_t, k: string, v: string) { if (k === 'font') font = v; if (k === 'fillStyle') { fill = v; ops.push(`fillStyle=${v}`); } return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, ops };
}
const OPTS = { font: 'Anton', typo: DEFAULT_TYPO, title: 'T', artist: 'A' };
const run = (t: number) => { const f = fakeCtx(); drawEditLetter(f.ctx, 640, 360, t, scenes(), OPTS); return f.ops; };

test('desenho: determinístico (mesmo instante → mesmas operações) e muda ao longo do tempo', () => {
  assert.deepEqual(run(1.3), run(1.3));
  assert.notDeepEqual(run(1.3), run(2.6));
});

test('desenho: palavra gigante mostra as letras da palavra, na cor da cena', () => {
  const ops = run(1.3); // cena 0 (EVERY): fundo bordô, texto creme
  assert.ok(ops.includes(`fillStyle=${EL_DARK}`) && ops.includes(`fillStyle=${EL_LIGHT}`));
  assert.ok(ops.indexOf(`fillStyle=${EL_DARK}`) < ops.indexOf('fillRect(0,0,640,360)'));
  const letters = ops.filter((o) => o.startsWith('fillText(')).map((o) => o.slice(9, 10)).join('');
  assert.equal(letters, 'EVERY');
});

test('desenho: linha escrita só mostra as palavras que já começaram', () => {
  const s = scenes();
  const small = s.find((x) => x.kind === 'small')!;
  const w = small.kind === 'small' ? small.words : [];
  const text = (t: number) => { const f = fakeCtx(); drawEditLetter(f.ctx, 640, 360, t, s, OPTS); return f.ops.filter((o) => o.startsWith('fillText(')).map((o) => o.slice(9, 10)).join(''); };
  const early = text(w[1].start - 0.01);
  const later = text(w[4].end - 0.001 > w[3].start + 1 ? w[3].start + 1 : w[3].start + 0.8);
  assert.ok(early.startsWith('every') && !early.includes('l'.repeat(1) + 'etter'));
  assert.ok(later.length > early.length);
});

test('desenho: sem letra sincronizada mostra título e artista em vez de ecrã vazio', () => {
  const f = fakeCtx();
  drawEditLetter(f.ctx, 640, 360, 3, [], OPTS);
  assert.deepEqual(f.ops.filter((o) => o.startsWith('fillText(')).map((o) => o.split(',')[0]), ['fillText(T', 'fillText(A']);
});

/* ---- exclusividade VIP ---- */
test('Edit Letter é um efeito premium reconhecido (mesma permissão dos efeitos VIP)', () => {
  assert.ok(isEffect('editletter') && isPremiumEffect('editletter') && isEditLetter('editletter'));
  assert.ok(PREMIUM_EFFECTS.includes('editletter'));
  assert.equal(isEditLetter('soft'), false);
  assert.ok(FEATURE_CATALOG.some((f) => f.id === 'effects' && /Edit Letter/.test(f.label) && f.plan === 'vip'));
});

test('FREE nunca fica com o efeito: restrictStyle volta a Soft; VIP mantém', () => {
  const s = { layout: 1 as const, effect: 'editletter' as const, typo: DEFAULT_TYPO };
  assert.equal(restrictStyle(s, FREE).effect, 'soft');
  assert.equal(restrictStyle(s, VIP).effect, 'editletter');
  for (const e of ['normal', 'soft', 'fluid'] as const) assert.equal(restrictStyle({ ...s, effect: e }, FREE).effect, e);
});

test('presets com Edit Letter só se aplicam com VIP (também os guardados)', () => {
  const p: StylePreset = { id: 'el', name: 'EL', layout: 1, effect: 'editletter', bg: 'cover', font: 'anton', typo: DEFAULT_TYPO };
  assert.equal(presetAllowed(p, FREE), false);
  assert.equal(presetAllowed(p, VIP), true);
  assert.equal(sanitizePresets([p], FONTS).length, 1);
  for (const b of BUILTIN_PRESETS) assert.notEqual(b.effect, 'editletter');
});

test('servidor: preferências de FREE não gravam nem devolvem Edit Letter; as guardadas mantêm-se para quem volta ao VIP', () => {
  const stored = sanitizePrefs({ lyricEffect: 'editletter', lyricFont: 'lato' }, FONTS);
  assert.equal(stored.lyricEffect, 'editletter');
  assert.equal(prefsForRead(stored, FREE).lyricEffect, undefined);
  assert.equal(prefsForRead(stored, VIP).lyricEffect, 'editletter');
  const incoming = sanitizePrefs({ lyricEffect: 'editletter' }, FONTS);
  assert.equal(prefsForWrite({}, incoming, FREE).lyricEffect, undefined);
  assert.equal(prefsForWrite({}, incoming, VIP).lyricEffect, 'editletter');
});
