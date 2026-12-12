import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminActionAllowed, canAccessAdmin, computeStats, grantActive, resolveAccountPlan, sanitizePrefs, sanitizeSearch, shouldBootstrapAdmin, validateEmail, validateName, validatePassword, validateReason, isUuid } from '../shared/accounts';

const NOW = new Date('2026-12-11T12:00:00Z');
const activeSub = { status: 'active', currentPeriodEnd: '2027-01-10T00:00:00Z', statusChangedAt: null };

test('registo: validação de nome, email e palavra-passe', () => {
  assert.equal(validateName(' A ').ok, false);
  assert.equal(validateName('<b>x</b>').ok, false);
  assert.deepEqual(validateName('  Maria   Silva '), { ok: true, value: 'Maria Silva' });
  assert.equal(validateEmail('a@b.co'), true);
  assert.equal(validateEmail('a@b'), false);
  assert.equal(validatePassword('1234567').ok, false);
  assert.equal(validatePassword('12345678').ok, true);
});

test('só o papel admin acede ao painel (support e nulo não)', () => {
  assert.equal(canAccessAdmin('admin'), true);
  for (const r of ['support', '', null, undefined, 'ADMIN', 'user']) assert.equal(canAccessAdmin(r as never), false);
});

test('primeiro admin: só com email confirmado e igual ao configurado, e só se não houver admins', () => {
  const base = { email: 'Dono@Exemplo.com', emailConfirmed: true, bootstrapEmail: 'dono@exemplo.com', adminCount: 0 };
  assert.equal(shouldBootstrapAdmin(base), true);
  assert.equal(shouldBootstrapAdmin({ ...base, emailConfirmed: false }), false);
  assert.equal(shouldBootstrapAdmin({ ...base, adminCount: 1 }), false);
  assert.equal(shouldBootstrapAdmin({ ...base, bootstrapEmail: undefined }), false);
  assert.equal(shouldBootstrapAdmin({ ...base, email: 'outro@exemplo.com' }), false);
  assert.equal(shouldBootstrapAdmin({ ...base, email: null }), false);
});

test('ações de admin: não se suspende a si próprio nem mexe noutros admins', () => {
  assert.equal(adminActionAllowed({ actorId: 'a', targetId: 'a', targetIsAdmin: true, action: 'suspend' }).ok, false);
  assert.equal(adminActionAllowed({ actorId: 'a', targetId: 'b', targetIsAdmin: true, action: 'suspend' }).ok, false);
  assert.equal(adminActionAllowed({ actorId: 'a', targetId: 'b', targetIsAdmin: false, action: 'suspend' }).ok, true);
  assert.equal(adminActionAllowed({ actorId: 'a', targetId: 'b', targetIsAdmin: false, action: 'grant_vip' }).ok, true);
});

test('pesquisa: remove caracteres que alteram filtros PostgREST', () => {
  assert.equal(sanitizeSearch('a,b)or(id.eq.1'), 'a b or id.eq.1');
  assert.equal(sanitizeSearch('x*%"\''), 'x');
  assert.equal(sanitizeSearch(123), '');
  assert.equal(sanitizeSearch('a'.repeat(200)).length, 60);
});

test('motivo e uuid', () => {
  assert.equal(validateReason('ok').ok, false);
  assert.equal(validateReason('Cortesia do suporte').ok, true);
  assert.equal(isUuid('11111111-1111-4111-8111-111111111111'), true);
  assert.equal(isUuid('1; drop table'), false);
});

test('plano: subscrição válida → VIP; conta suspensa → FREE mesmo com subscrição ou concessão', () => {
  assert.equal(resolveAccountPlan({ status: 'active', subs: [activeSub], grants: [], now: NOW }).entitlements.plan, 'vip');
  assert.equal(resolveAccountPlan({ status: 'suspended', subs: [activeSub], grants: [{ planId: 'vip', expiresAt: null, revokedAt: null }], now: NOW }).entitlements.plan, 'free');
  assert.equal(resolveAccountPlan({ status: 'qualquer', subs: [activeSub], grants: [], now: NOW }).entitlements.plan, 'free');
});

test('concessão manual: ativa, expirada e revogada', () => {
  const g = { planId: 'vip' as const, expiresAt: null, revokedAt: null };
  assert.equal(resolveAccountPlan({ status: 'active', subs: [], grants: [g], now: NOW }).source, 'manual');
  assert.equal(grantActive({ ...g, expiresAt: '2026-12-01T00:00:00Z' }, NOW), false);
  assert.equal(grantActive({ ...g, expiresAt: '2027-01-01T00:00:00Z' }, NOW), true);
  assert.equal(grantActive({ ...g, revokedAt: '2026-12-10T00:00:00Z' }, NOW), false);
  assert.equal(resolveAccountPlan({ status: 'active', subs: [], grants: [{ ...g, revokedAt: '2026-12-10T00:00:00Z' }], now: NOW }).entitlements.plan, 'free');
});

test('subscrição cancelada e sem concessão → FREE', () => {
  const dead = { status: 'canceled', currentPeriodEnd: null, statusChangedAt: null };
  assert.equal(resolveAccountPlan({ status: 'active', subs: [dead], grants: [], now: NOW }).entitlements.plan, 'free');
});

test('preferências: só valores conhecidos', () => {
  const ids = ['anton', 'lato'];
  assert.deepEqual(sanitizePrefs({ lyricFont: 'lato', lyricEffect: 'fluid', layout: 2, x: 1 }, ids), { lyricFont: 'lato', lyricEffect: 'fluid', layout: 2 });
  assert.deepEqual(sanitizePrefs({ lyricFont: 'evil', lyricEffect: 'x', layout: 9 }, ids), {});
  assert.deepEqual(sanitizePrefs(null, ids), {});
});

test('estatísticas: VIP por subscrição e manual sem dupla contagem; receitas por moeda', () => {
  const s = computeStats({
    totalUsers: 5, suspendedUsers: 1, userIds: ['u1', 'u2', 'u3', 'u4', 'u5'], now: NOW,
    subs: [{ userId: 'u1', ...activeSub }, { userId: 'u2', status: 'canceled', currentPeriodEnd: null, statusChangedAt: null }, { userId: 'ghost', ...activeSub }],
    grants: [{ userId: 'u1', planId: 'vip', expiresAt: null, revokedAt: null }, { userId: 'u3', planId: 'vip', expiresAt: null, revokedAt: null }],
    transactions: [{ status: 'completed', amount: '599', currency: 'USD' }, { status: 'completed', amount: '599', currency: 'USD' }, { status: 'past_due', amount: '599', currency: 'USD' }],
  });
  assert.equal(s.vipUsers, 2); // u1 (subscrição) + u3 (manual); 'ghost' não existe
  assert.equal(s.vipBySubscription, 1);
  assert.equal(s.vipManual, 1);
  assert.equal(s.freeUsers, 3);
  assert.deepEqual(s.revenue, { USD: 1198 });
  assert.equal(s.completedPayments, 2);
  assert.equal(s.subscriptions.canceled, 1);
  assert.equal(s.subscriptions.active, 2);
});
