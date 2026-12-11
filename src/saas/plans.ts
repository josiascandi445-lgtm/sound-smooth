// As regras vivem em shared/entitlements.ts (fonte única, também usada pelo backend).
export type { Entitlements, ExportQuality, PlanId, PlanFeatures } from '../../shared/entitlements';
import { buildEntitlements } from '../../shared/entitlements';

/** Só para quando o backend não responde (ex.: `npm run dev`). Nunca concede VIP. */
export const FREE_FALLBACK = buildEntitlements('free');
