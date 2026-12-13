import test from 'node:test';
import assert from 'node:assert/strict';
import { prefsForRead, prefsForWrite, sanitizePrefs } from '../shared/accounts';
import { BUILTIN_PRESETS, DEFAULT_TYPO, isDefaultTypo, presetAllowed, restrictStyle, sanitizePresets, sanitizeTypo, wordFx } from '../shared/style';
import { DEFAULT_PLANS } from '../shared/entitlements';

const FREE = DEFAULT_PLANS.free.features;
const VIP = DEFAULT_PLANS.vip.features;
const FONTS = ['anton', 'lato', 'montserrat', 'poppins', 'playfair'];

test('tipografia: valores limitados e por omissão iguais ao comportamento atual', () => {
  assert.deepEqual(sanitizeTypo(undefined), DEFAULT_TYPO);
  assert.ok(isDefaultTypo(sanitizeTypo({})));
  assert.deepEqual(sanitizeTypo({ size: 9999, spacing: -50, lineHeight: 'x', upper: 'sim' }), { size: 140, spacing: -2, lineHeight: 120, upper: false });
  assert.equal(sanitizeTypo({ size: 112.4 }).size, 112);
});

test('efeitos: o progresso 0 e 1 deixa a palavra em repouso (exceto reveal em 0)', () => {
  for (const e of ['wave', 'pulse'] as const) {
    for (const p of [0, 1]) { const f = wordFx(e, p); assert.ok(Math.abs(f.dy) < 1e-9 && Math.abs(f.scale - 1) < 1e-9 && f.glow < 1e-9 && f.alpha === 1); }
    assert.ok(wordFx(e, 0.5).glow > 0.2);
  }
  assert.ok(wordFx('wave', 0.5).dy < 0);
  assert.ok(wordFx('pulse', 0.5).scale > 1);
  const r0 = wordFx('reveal', 0), r1 = wordFx('reveal', 1);
  assert.ok(r0.dy > 0 && r0.alpha < 1);
  assert.deepEqual([r1.dy, r1.alpha], [0, 1]);
  assert.deepEqual(wordFx('soft', 0.5), { dy: 0, scale: 1, glow: 0, alpha: 1 });
});

test('restrictStyle: FREE cai para o comportamento base, VIP mantém', () => {
  const s = { layout: 3 as const, effect: 'wave' as const, typo: { size: 120, spacing: 3, lineHeight: 140, upper: true } };
  assert.deepEqual(restrictStyle(s, FREE), { layout: 1, effect: 'soft', typo: DEFAULT_TYPO });
  assert.deepEqual(restrictStyle(s, VIP), s);
  assert.equal(restrictStyle({ ...s, layout: 2, effect: 'fluid' }, FREE).layout, 2);
});

test('presets: validação, limite e duplicados', () => {
  const ok = { id: 'meu-1', name: '  Meu   estilo ', layout: 3, effect: 'wave', bg: 'red', font: 'lato', typo: { size: 110 } };
  const out = sanitizePresets([ok, ok, { ...ok, id: 'X Y' }, { ...ok, id: 'b', font: 'evil' }, { ...ok, id: 'c', layout: 9 }, null, 5], FONTS);
  assert.equal(out.length, 1);
  assert.equal(out[0].name, 'Meu estilo');
  assert.equal(out[0].typo.size, 110);
  const many = Array.from({ length: 30 }, (_, i) => ({ ...ok, id: `p-${i}` }));
  assert.equal(sanitizePresets(many, FONTS).length, 12);
  assert.equal(sanitizePresets('x', FONTS).length, 0);
  assert.equal(sanitizePresets([{ ...ok, name: 'a'.repeat(200) }], FONTS)[0].name.length, 30);
});

test('presets incluídos são válidos e dependem do plano', () => {
  assert.equal(sanitizePresets(BUILTIN_PRESETS, FONTS).length, BUILTIN_PRESETS.length);
  assert.ok(BUILTIN_PRESETS.every((p) => presetAllowed(p, VIP)));
  assert.equal(presetAllowed(BUILTIN_PRESETS.find((p) => p.id === 'b-classico')!, FREE), true);
  assert.equal(BUILTIN_PRESETS.filter((p) => presetAllowed(p, FREE)).length, 1);
});

test('preferências: sanitize aceita novos campos e descarta o resto', () => {
  const p = sanitizePrefs({ lyricEffect: 'pulse', layout: 4, typo: { size: 90 }, presets: [], x: 1 }, FONTS);
  assert.deepEqual(p, { lyricEffect: 'pulse', layout: 4, typo: { size: 90, spacing: 0, lineHeight: 120, upper: false }, presets: [] });
  assert.deepEqual(sanitizePrefs({ lyricEffect: 'boom', layout: 5 }, FONTS), {});
});

test('preferências: backend não deixa FREE gravar valores VIP e preserva os já guardados', () => {
  const stored = sanitizePrefs({ lyricEffect: 'wave', layout: 3, typo: { size: 120 }, presets: [{ id: 'a', name: 'A', layout: 3, effect: 'wave', bg: 'cover', font: 'lato', typo: {} }] }, FONTS);
  const incoming = sanitizePrefs({ lyricEffect: 'pulse', layout: 4, typo: { size: 70 }, presets: [], lyricFont: 'lato' }, FONTS);
  const w = prefsForWrite(stored, incoming, FREE);
  assert.equal(w.lyricEffect, undefined);
  assert.equal(w.layout, undefined);
  assert.equal(w.typo?.size, 120);
  assert.equal(w.presets?.length, 1);
  assert.equal(w.lyricFont, 'lato');
  const v = prefsForWrite(stored, incoming, VIP);
  assert.equal(v.layout, 4); assert.equal(v.typo?.size, 70); assert.equal(v.presets?.length, 0);
});

test('preferências: leitura esconde valores VIP a quem não tem plano', () => {
  const stored = sanitizePrefs({ lyricEffect: 'wave', layout: 3, typo: { size: 120 }, presets: [], lyricFont: 'lato' }, FONTS);
  assert.deepEqual(prefsForRead(stored, FREE), { lyricFont: 'lato' });
  assert.deepEqual(prefsForRead(stored, VIP), stored);
});
