import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEATURE_CATALOG } from '../shared/features';
import { DEFAULT_PLANS } from '../shared/entitlements';

test('catálogo: toda a funcionalidade VIP aponta para uma permissão real do backend', () => {
  for (const f of FEATURE_CATALOG.filter((x) => x.plan === 'vip')) {
    assert.ok(f.entitlement, f.id);
    assert.ok(f.entitlement! in DEFAULT_PLANS.vip.features, f.id);
    assert.equal(DEFAULT_PLANS.free.features[f.entitlement!], false, `${f.id} não pode estar no FREE`);
  }
});
test('catálogo: as funcionalidades VIP anunciadas como disponíveis são exatamente as implementadas', () => {
  const vipAvail = FEATURE_CATALOG.filter((f) => f.plan === 'vip' && f.status === 'available').map((f) => f.id);
  assert.deepEqual(vipAvail, ['word-editor', 'cinema', 'typography', 'effects', 'presets', 'premium-layouts']);
});
test('catálogo: ids únicos', () => {
  assert.equal(new Set(FEATURE_CATALOG.map((f) => f.id)).size, FEATURE_CATALOG.length);
});
