/**
 * Planos e limites. Hoje só existe o plano "free", com tudo liberto.
 * Quando houver pagamentos, basta atribuir "pro" no backend (/api/me) e apertar os limites do "free" aqui.
 */
export type PlanId = 'free' | 'pro';
export type ExportQuality = 720 | 1280;

export interface Plan {
  id: PlanId;
  name: string;
  exportQualities: ExportQuality[];
  /** duração máxima de um export em segundos (null = sem limite) */
  maxExportSeconds: number | null;
}

export const PLANS: Record<PlanId, Plan> = {
  free: { id: 'free', name: 'Free', exportQualities: [720, 1280], maxExportSeconds: null },
  pro: { id: 'pro', name: 'Pro', exportQualities: [720, 1280], maxExportSeconds: null },
};
