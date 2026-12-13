/**
 * Regras de contas e administração, puras e testáveis. O backend aplica-as; o frontend nunca decide acesso.
 */
import { isEffect, isLayout, isPremiumEffect, isPremiumLayout, sanitizePresets, sanitizeTypo, type LayoutId, type LyricEffectId, type StylePreset, type StyleFeatures, type Typo } from './style';
import { DEFAULT_PLANS, effectivePlan, buildEntitlements, type Entitlements, type Overrides, type PlanConfig, type PlanId, type SubscriptionState } from './entitlements';

/* ----------------------------- validação de entrada ----------------------------- */

export const PASSWORD_MIN = 8;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateName(v: unknown): { ok: true; value: string } | { ok: false; error: string } {
  const s = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '';
  if (s.length < 2) return { ok: false, error: 'Indique o seu nome (mínimo 2 letras).' };
  if (s.length > 80) return { ok: false, error: 'O nome é demasiado longo (máximo 80).' };
  if (/[<>]/.test(s)) return { ok: false, error: 'O nome contém caracteres não permitidos.' };
  return { ok: true, value: s };
}
export const validateEmail = (v: unknown): v is string => typeof v === 'string' && v.length <= 254 && EMAIL_RE.test(v.trim());
export function validatePassword(v: unknown): { ok: true } | { ok: false; error: string } {
  if (typeof v !== 'string' || v.length < PASSWORD_MIN) return { ok: false, error: `A palavra-passe deve ter pelo menos ${PASSWORD_MIN} caracteres.` };
  if (v.length > 128) return { ok: false, error: 'A palavra-passe é demasiado longa.' };
  return { ok: true };
}

/* --------------------------------- permissões --------------------------------- */

export type Role = 'admin' | 'support';
/** Só `admin` acede ao painel nesta fase; `support` fica reservado para o futuro (sem acesso). */
export const canAccessAdmin = (role: string | null | undefined): boolean => role === 'admin';

/**
 * Primeiro administrador: só se NÃO existir nenhum, o email estiver confirmado e coincidir com a variável protegida
 * ADMIN_BOOTSTRAP_EMAIL (definida no Cloudflare, nunca no frontend). Depois de existir um admin, esta via deixa de funcionar.
 */
export function shouldBootstrapAdmin(i: { email: string | null; emailConfirmed: boolean; bootstrapEmail: string | undefined; adminCount: number }): boolean {
  if (i.adminCount > 0 || !i.emailConfirmed || !i.email || !i.bootstrapEmail) return false;
  return i.email.trim().toLowerCase() === i.bootstrapEmail.trim().toLowerCase();
}

export type AdminAction = 'suspend' | 'reactivate' | 'grant_vip' | 'revoke_vip';
/** Um administrador não pode suspender-se a si próprio nem mexer em outros administradores. */
export function adminActionAllowed(a: { actorId: string; targetId: string; targetIsAdmin: boolean; action: AdminAction }): { ok: true } | { ok: false; error: string } {
  if (a.actorId === a.targetId && (a.action === 'suspend')) return { ok: false, error: 'Não pode suspender a sua própria conta.' };
  if (a.targetIsAdmin && a.actorId !== a.targetId && (a.action === 'suspend' || a.action === 'revoke_vip' || a.action === 'grant_vip'))
    return { ok: false, error: 'Não é possível alterar outra conta administrativa por este painel.' };
  return { ok: true };
}

/** Texto de pesquisa seguro para filtros PostgREST (remove caracteres que alteram a sintaxe do filtro). */
export function sanitizeSearch(q: unknown): string {
  return (typeof q === 'string' ? q : '').replace(/[,()*%\\:"']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
}

export const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);

export function validateReason(v: unknown): { ok: true; value: string } | { ok: false; error: string } {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < 3) return { ok: false, error: 'Indique o motivo (obrigatório para o registo).' };
  if (s.length > 300) return { ok: false, error: 'O motivo é demasiado longo (máximo 300).' };
  return { ok: true, value: s };
}

/* --------------------------- plano efetivo de uma conta --------------------------- */

export type AccountStatus = 'active' | 'suspended';
export interface ManualGrant { planId: PlanId; expiresAt: string | null; revokedAt: string | null }

export const grantActive = (g: ManualGrant, now: Date): boolean =>
  g.planId === 'vip' && !g.revokedAt && (!g.expiresAt || Date.parse(g.expiresAt) > now.getTime());

/**
 * Plano final: conta suspensa → FREE; subscrição Paddle válida ou concessão manual ativa → VIP; caso contrário FREE.
 * `source` diz de onde vem o VIP (útil no painel); nunca é decidido pelo cliente.
 */
export function resolveAccountPlan(i: {
  status: AccountStatus | string;
  subs: SubscriptionState[];
  grants: ManualGrant[];
  now: Date;
  plans?: Record<PlanId, PlanConfig>;
  overrides?: Overrides;
}): { entitlements: Entitlements; source: 'subscription' | 'manual' | 'none' } {
  const plans = i.plans ?? DEFAULT_PLANS;
  if (i.status !== 'active') return { entitlements: buildEntitlements('free', plans, i.overrides), source: 'none' };
  const grace = plans.vip.limits.pastDueGraceDays;
  if (i.subs.some((s) => effectivePlan(s, i.now, grace) === 'vip')) return { entitlements: buildEntitlements('vip', plans, i.overrides), source: 'subscription' };
  if (i.grants.some((g) => grantActive(g, i.now))) return { entitlements: buildEntitlements('vip', plans, i.overrides), source: 'manual' };
  return { entitlements: buildEntitlements('free', plans, i.overrides), source: 'none' };
}

/* ------------------------------- preferências ------------------------------- */

export interface Prefs {
  lyricFont?: string;
  lyricEffect?: LyricEffectId;
  layout?: LayoutId;
  typo?: Typo;
  presets?: StylePreset[];
}
/** Aceita só chaves e valores conhecidos; o resto é descartado. */
export function sanitizePrefs(v: unknown, fontIds: string[]): Prefs {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const out: Prefs = {};
  if (typeof o.lyricFont === 'string' && fontIds.includes(o.lyricFont)) out.lyricFont = o.lyricFont;
  if (isEffect(o.lyricEffect)) out.lyricEffect = o.lyricEffect;
  if (isLayout(o.layout)) out.layout = o.layout;
  if (o.typo && typeof o.typo === 'object') out.typo = sanitizeTypo(o.typo);
  if (Array.isArray(o.presets)) out.presets = sanitizePresets(o.presets, fontIds);
  return out;
}

/** Resposta de leitura: quem não tem o plano não recebe valores VIP (ficam guardados para se voltar a subscrever). */
export function prefsForRead(p: Prefs, f: StyleFeatures): Prefs {
  const out: Prefs = { ...p };
  if (out.lyricEffect && isPremiumEffect(out.lyricEffect) && !f.effectsPremium) delete out.lyricEffect;
  if (out.layout && isPremiumLayout(out.layout) && !f.premiumLayouts) delete out.layout;
  if (!f.typographyAdvanced) delete out.typo;
  if (!f.presets) delete out.presets;
  return out;
}

/** Escrita: valores VIP de quem não tem o plano são ignorados e os já guardados mantêm-se. */
export function prefsForWrite(existing: Prefs, incoming: Prefs, f: StyleFeatures): Prefs {
  const out: Prefs = { ...incoming };
  if (out.lyricEffect && isPremiumEffect(out.lyricEffect) && !f.effectsPremium) delete out.lyricEffect;
  if (out.layout && isPremiumLayout(out.layout) && !f.premiumLayouts) delete out.layout;
  if (!f.typographyAdvanced) { delete out.typo; if (existing.typo) out.typo = existing.typo; }
  if (!f.presets) { delete out.presets; if (existing.presets) out.presets = existing.presets; }
  return out;
}

/* --------------------------------- estatísticas --------------------------------- */

export interface StatsInput {
  totalUsers: number;
  suspendedUsers: number;
  subs: (SubscriptionState & { userId: string })[];
  grants: (ManualGrant & { userId: string })[];
  userIds: string[];
  transactions: { status: string; amount: string | null; currency: string | null }[];
  now: Date;
}
export interface Stats {
  totalUsers: number; freeUsers: number; vipUsers: number; vipBySubscription: number; vipManual: number; suspendedUsers: number;
  subscriptions: { active: number; past_due: number; paused: number; canceled: number; other: number };
  /** soma por moeda dos pagamentos concluídos (valores como guardados; unidade menor, ex.: cêntimos) */
  revenue: Record<string, number>;
  completedPayments: number;
}
export function computeStats(i: StatsInput): Stats {
  const grace = DEFAULT_PLANS.vip.limits.pastDueGraceDays;
  const known = new Set(i.userIds);
  const bySub = new Set<string>(), manual = new Set<string>();
  for (const s of i.subs) if (known.has(s.userId) && effectivePlan(s, i.now, grace) === 'vip') bySub.add(s.userId);
  for (const g of i.grants) if (known.has(g.userId) && grantActive(g, i.now) && !bySub.has(g.userId)) manual.add(g.userId);
  const vip = bySub.size + manual.size;
  const c = { active: 0, past_due: 0, paused: 0, canceled: 0, other: 0 };
  for (const s of i.subs) {
    if (s.status === 'active' || s.status === 'trialing') c.active++;
    else if (s.status === 'past_due') c.past_due++;
    else if (s.status === 'paused') c.paused++;
    else if (s.status === 'canceled') c.canceled++;
    else c.other++;
  }
  const revenue: Record<string, number> = {};
  let n = 0;
  for (const t of i.transactions) {
    if (t.status !== 'completed' && t.status !== 'paid') continue;
    n++;
    const v = Number(t.amount);
    if (Number.isFinite(v) && t.currency) revenue[t.currency] = (revenue[t.currency] ?? 0) + v;
  }
  return { totalUsers: i.totalUsers, freeUsers: Math.max(0, i.totalUsers - vip), vipUsers: vip, vipBySubscription: bySub.size, vipManual: manual.size, suspendedUsers: i.suspendedUsers, subscriptions: c, revenue, completedPayments: n };
}
