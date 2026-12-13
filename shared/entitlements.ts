/**
 * Fonte única das regras de plano. Usada pelo backend (Functions), pelo frontend (só para tipos e fallback
 * offline) e pelos testes. O backend é a autoridade: o frontend nunca decide acesso VIP.
 * Em produção os limites vêm da tabela `plans` (e `user_limit_overrides`); DEFAULT_PLANS é o seed e o fallback.
 */
export type PlanId = 'free' | 'vip';
export type ExportQuality = 720 | 1080;
export type SubscriptionStatus = 'active' | 'trialing' | 'past_due' | 'paused' | 'canceled';

export interface PlanFeatures {
  wordEditor: boolean;
  typographyAdvanced: boolean;
  effectsPremium: boolean;
  presets: boolean;
  premiumLayouts: boolean;
  /** vista cinema: carrossel animado das músicas */
  premiumCarousel: boolean;
}

export interface PlanLimits {
  maxProjects: number;
  exportQualities: ExportQuality[];
  /** dias de VIP mantidos depois de um pagamento falhado (past_due) */
  pastDueGraceDays: number;
  deletedRetentionDays: number;
}

export interface PlanConfig {
  id: PlanId;
  limits: PlanLimits;
  features: PlanFeatures;
}

export interface Entitlements {
  plan: PlanId;
  maxProjects: number;
  exportQualities: ExportQuality[];
  features: PlanFeatures;
}

export const DEFAULT_PLANS: Record<PlanId, PlanConfig> = {
  free: {
    id: 'free',
    limits: { maxProjects: 3, exportQualities: [720, 1080], pastDueGraceDays: 0, deletedRetentionDays: 0 },
    features: { wordEditor: false, typographyAdvanced: false, effectsPremium: false, presets: false, premiumLayouts: false, premiumCarousel: false },
  },
  vip: {
    id: 'vip',
    limits: { maxProjects: 30, exportQualities: [720, 1080], pastDueGraceDays: 5, deletedRetentionDays: 30 },
    features: { wordEditor: true, typographyAdvanced: true, effectsPremium: true, presets: true, premiumLayouts: true, premiumCarousel: true },
  },
};

/** Estado mínimo da subscrição guardado na base de dados. */
export interface SubscriptionState {
  status: string;
  currentPeriodEnd: string | null;
  /** quando o estado atual começou (usado para o prazo de tolerância do past_due) */
  statusChangedAt: string | null;
}

/** Tolerância se os webhooks de renovação se atrasarem: depois disto o cron de reconciliação deve já ter corrigido. */
export const ACTIVE_SAFETY_DAYS = 3;
const DAY = 86_400_000;

/**
 * Decide o plano efetivo. Falha sempre "fechado": qualquer estado desconhecido, ausente ou duvidoso dá FREE.
 * Nota Paddle: um cancelamento agendado mantém o estado `active` até ao fim do período e só depois passa a `canceled`.
 */
export function effectivePlan(sub: SubscriptionState | null, now: Date, pastDueGraceDays: number): PlanId {
  if (!sub) return 'free';
  const end = sub.currentPeriodEnd ? Date.parse(sub.currentPeriodEnd) : NaN;
  switch (sub.status) {
    case 'active':
    case 'trialing':
      if (!Number.isNaN(end) && now.getTime() > end + ACTIVE_SAFETY_DAYS * DAY) return 'free';
      return 'vip';
    case 'past_due': {
      const since = sub.statusChangedAt ? Date.parse(sub.statusChangedAt) : NaN;
      if (Number.isNaN(since)) return 'free';
      return now.getTime() - since <= pastDueGraceDays * DAY ? 'vip' : 'free';
    }
    default: // paused, canceled, desconhecido
      return 'free';
  }
}

export interface Overrides {
  limits?: Partial<PlanLimits>;
  features?: Partial<PlanFeatures>;
}

export function buildEntitlements(planId: PlanId, plans: Record<PlanId, PlanConfig> = DEFAULT_PLANS, overrides?: Overrides): Entitlements {
  const p = plans[planId] ?? plans.free;
  const limits = { ...p.limits, ...(overrides?.limits ?? {}) };
  return {
    plan: p.id,
    maxProjects: limits.maxProjects,
    exportQualities: limits.exportQualities,
    features: { ...p.features, ...(overrides?.features ?? {}) },
  };
}

/** Escolhe a melhor subscrição do utilizador (pode haver várias) e devolve as permissões finais. */
export function entitlementsFor(
  subs: SubscriptionState[],
  now: Date,
  plans: Record<PlanId, PlanConfig> = DEFAULT_PLANS,
  overrides?: Overrides,
): Entitlements {
  const grace = plans.vip.limits.pastDueGraceDays;
  const hasVip = subs.some((s) => effectivePlan(s, now, grace) === 'vip');
  return buildEntitlements(hasVip ? 'vip' : 'free', plans, overrides);
}
