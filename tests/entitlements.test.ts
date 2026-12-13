import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTIVE_SAFETY_DAYS, DEFAULT_PLANS, buildEntitlements, effectivePlan, entitlementsFor } from '../shared/entitlements';

const NOW = new Date('2026-12-10T12:00:00Z');

test('planos por defeito seguem a especificação aprovada', () => {
  const f = buildEntitlements('free');
  assert.equal(f.maxProjects, 3);
  assert.deepEqual(f.exportQualities, [720, 1080]);
  assert.equal(f.features.wordEditor, false);
  assert.equal(f.features.presets, false);
  const v = buildEntitlements('vip');
  assert.equal(v.maxProjects, 30);
  assert.equal(v.features.wordEditor, true);
  assert.equal(v.features.premiumLayouts, true);
  assert.equal(v.features.premiumCarousel, true);
});

test('nenhum limite de plano na exportação (1080p e sem marca de água para todos)', () => {
  for (const id of ['free', 'vip'] as const) assert.deepEqual(DEFAULT_PLANS[id].limits.exportQualities, [720, 1080]);
});

test('sem subscrição, estado desconhecido ou datas inválidas dão FREE (falha fechada)', () => {
  assert.equal(effectivePlan(null, NOW, 5), 'free');
  assert.equal(effectivePlan({ status: 'whatever', currentPeriodEnd: null, statusChangedAt: null }, NOW, 5), 'free');
  assert.equal(effectivePlan({ status: 'unknown:x', currentPeriodEnd: null, statusChangedAt: null }, NOW, 5), 'free');
  assert.equal(effectivePlan({ status: 'past_due', currentPeriodEnd: null, statusChangedAt: null }, NOW, 5), 'free');
});

test('active e trialing dão VIP; paused e canceled dão FREE', () => {
  const end = '2027-01-10T00:00:00Z';
  assert.equal(effectivePlan({ status: 'active', currentPeriodEnd: end, statusChangedAt: null }, NOW, 5), 'vip');
  assert.equal(effectivePlan({ status: 'trialing', currentPeriodEnd: end, statusChangedAt: null }, NOW, 5), 'vip');
  assert.equal(effectivePlan({ status: 'paused', currentPeriodEnd: end, statusChangedAt: null }, NOW, 5), 'free');
  assert.equal(effectivePlan({ status: 'canceled', currentPeriodEnd: end, statusChangedAt: null }, NOW, 5), 'free');
});

test('active com período já terminado há mais do que a tolerância (webhook perdido) dá FREE', () => {
  const end = new Date(NOW.getTime() - (ACTIVE_SAFETY_DAYS + 0.1) * 86_400_000).toISOString();
  assert.equal(effectivePlan({ status: 'active', currentPeriodEnd: end, statusChangedAt: null }, NOW, 5), 'free');
  const recent = new Date(NOW.getTime() - 1 * 86_400_000).toISOString();
  assert.equal(effectivePlan({ status: 'active', currentPeriodEnd: recent, statusChangedAt: null }, NOW, 5), 'vip');
});

test('past_due mantém VIP durante o prazo de tolerância e depois deixa de manter', () => {
  const since = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
  assert.equal(effectivePlan({ status: 'past_due', currentPeriodEnd: null, statusChangedAt: since(4) }, NOW, 5), 'vip');
  assert.equal(effectivePlan({ status: 'past_due', currentPeriodEnd: null, statusChangedAt: since(6) }, NOW, 5), 'free');
});

test('várias subscrições: basta uma efetiva; overrides ajustam limites', () => {
  const dead = { status: 'canceled', currentPeriodEnd: null, statusChangedAt: null };
  const live = { status: 'active', currentPeriodEnd: '2027-01-10T00:00:00Z', statusChangedAt: null };
  assert.equal(entitlementsFor([dead, live], NOW).plan, 'vip');
  assert.equal(entitlementsFor([dead], NOW).plan, 'free');
  const e = entitlementsFor([], NOW, DEFAULT_PLANS, { limits: { maxProjects: 10 }, features: { presets: true } });
  assert.equal(e.maxProjects, 10);
  assert.equal(e.features.presets, true);
  assert.equal(e.features.wordEditor, false);
});
