/**
 * Catálogo comercial das funcionalidades, usado pela página de planos. Uma única fonte de verdade para dizer
 * o que existe HOJE (`available`) e o que ainda não foi implementado (`soon`). Nada é anunciado como disponível
 * se ainda não existe.
 */
import type { PlanFeatures } from './entitlements';

export interface FeatureInfo {
  id: string;
  label: string;
  plan: 'free' | 'vip';
  status: 'available' | 'soon';
  /** para funcionalidades VIP: a chave correspondente em PlanFeatures (verificada no backend) */
  entitlement?: keyof PlanFeatures;
}

export const FEATURE_CATALOG: FeatureInfo[] = [
  { id: 'line-sync', label: 'Letras sincronizadas por linha', plan: 'free', status: 'available' },
  { id: 'word-sync', label: 'Sincronização por palavra (quando o ficheiro tem tempos) e estimada', plan: 'free', status: 'available' },
  { id: 'manual-line', label: 'Editor manual por linha', plan: 'free', status: 'available' },
  { id: 'layouts', label: 'Layout 01 e Layout 02, estilos Normal, Soft e Fluid', plan: 'free', status: 'available' },
  { id: 'fonts', label: 'Escolha da fonte da legenda', plan: 'free', status: 'available' },
  { id: 'export', label: 'Exportação MP4 até 1080p, sem marca de água', plan: 'free', status: 'available' },
  { id: 'word-editor', label: 'Editor palavra a palavra (início e fim de cada palavra)', plan: 'vip', status: 'available', entitlement: 'wordEditor' },
  { id: 'cinema', label: 'Vista cinema: carrossel animado das suas músicas', plan: 'vip', status: 'available', entitlement: 'premiumCarousel' },
  { id: 'typography', label: 'Tipografia avançada', plan: 'vip', status: 'soon', entitlement: 'typographyAdvanced' },
  { id: 'effects', label: 'Efeitos e animações exclusivos', plan: 'vip', status: 'soon', entitlement: 'effectsPremium' },
  { id: 'presets', label: 'Presets personalizados', plan: 'vip', status: 'soon', entitlement: 'presets' },
  { id: 'premium-layouts', label: 'Layouts premium', plan: 'vip', status: 'soon', entitlement: 'premiumLayouts' },
];
