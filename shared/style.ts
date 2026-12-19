// Estilo da legenda partilhado entre interface, exportação e backend (validação). Sem dependências de browser.
import type { PlanFeatures } from './entitlements';

export type LyricEffectId = 'normal' | 'soft' | 'fluid' | 'wave' | 'pulse' | 'reveal' | 'editletter' | 'editstar' | 'smartbg' | 'smartmove' | 'mediaedit' | 'cartoon';
export const FREE_EFFECTS: LyricEffectId[] = ['normal', 'soft', 'fluid'];
export const PREMIUM_EFFECTS: LyricEffectId[] = ['wave', 'pulse', 'reveal', 'editletter', 'editstar', 'smartbg', 'smartmove', 'mediaedit', 'cartoon'];
/** Efeito que redesenha o ecrã inteiro (tipografia cinética) em vez de preencher a legenda do layout. */
export const isEditLetter = (e: LyricEffectId): boolean => e === 'editletter';
export const isEditStar = (e: LyricEffectId): boolean => e === 'editstar';
/** Efeitos que desenham o quadro todo num canvas (Edit Letter, Edit Star) em vez de usar a legenda do layout. */
export const isSmartBg = (e: LyricEffectId): boolean => e === 'smartbg';
export const isSmartMove = (e: LyricEffectId): boolean => e === 'smartmove';
export const isMediaEdit = (e: LyricEffectId): boolean => e === 'mediaedit';
export const isCartoon = (e: LyricEffectId): boolean => e === 'cartoon';
export const isStageEffect = (e: LyricEffectId): boolean => isEditLetter(e) || isEditStar(e) || isSmartBg(e) || isSmartMove(e) || isMediaEdit(e) || isCartoon(e);
export const ALL_EFFECTS: LyricEffectId[] = [...FREE_EFFECTS, ...PREMIUM_EFFECTS];
export const isEffect = (v: unknown): v is LyricEffectId => typeof v === 'string' && (ALL_EFFECTS as string[]).includes(v);
export const isPremiumEffect = (e: LyricEffectId): boolean => PREMIUM_EFFECTS.includes(e);

export type LayoutId = 1 | 2 | 3 | 4;
export const PREMIUM_LAYOUTS: LayoutId[] = [3, 4];
export const isLayout = (v: unknown): v is LayoutId => v === 1 || v === 2 || v === 3 || v === 4;
export const isPremiumLayout = (l: LayoutId): boolean => l >= 3;

/* ------------------------------- tipografia ------------------------------- */

export interface Typo {
  /** tamanho da letra em % do tamanho do layout */
  size: number;
  /** espaçamento entre letras, em centésimos de em */
  spacing: number;
  /** altura de linha em % do tamanho da letra */
  lineHeight: number;
  upper: boolean;
}
export const DEFAULT_TYPO: Typo = { size: 100, spacing: 0, lineHeight: 120, upper: false };
export const TYPO_LIMITS = {
  size: { min: 70, max: 140, step: 5 },
  spacing: { min: -2, max: 12, step: 1 },
  lineHeight: { min: 100, max: 180, step: 5 },
} as const;

const clampInt = (v: unknown, min: number, max: number, def: number): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : def;
  return Math.max(min, Math.min(max, n));
};

export function sanitizeTypo(v: unknown): Typo {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const L = TYPO_LIMITS;
  return {
    size: clampInt(o.size, L.size.min, L.size.max, DEFAULT_TYPO.size),
    spacing: clampInt(o.spacing, L.spacing.min, L.spacing.max, DEFAULT_TYPO.spacing),
    lineHeight: clampInt(o.lineHeight, L.lineHeight.min, L.lineHeight.max, DEFAULT_TYPO.lineHeight),
    upper: o.upper === true,
  };
}
export const isDefaultTypo = (t: Typo): boolean =>
  t.size === DEFAULT_TYPO.size && t.spacing === DEFAULT_TYPO.spacing && t.lineHeight === DEFAULT_TYPO.lineHeight && !t.upper;

/* --------------------------- efeitos por palavra --------------------------- */

export interface WordFx {
  /** deslocamento vertical em em (negativo = sobe) */
  dy: number;
  scale: number;
  /** intensidade do brilho 0..1 */
  glow: number;
  alpha: number;
}
const NONE: WordFx = { dy: 0, scale: 1, glow: 0, alpha: 1 };
const c01 = (x: number) => Math.max(0, Math.min(1, x));

/**
 * Efeitos premium. `p` é o progresso da palavra (0..1). A mesma função alimenta o CSS (variáveis inline)
 * e o canvas da exportação, para o vídeo ficar igual ao que se vê no player.
 */
export function wordFx(effect: LyricEffectId, p: number): WordFx {
  const q = c01(p);
  const s = Math.sin(Math.PI * q);
  switch (effect) {
    case 'wave': return { dy: -0.16 * s, scale: 1, glow: 0.3 * s, alpha: 1 };
    case 'pulse': return { dy: 0, scale: 1 + 0.14 * s, glow: 0.65 * s, alpha: 1 };
    case 'reveal': {
      const e = 1 - Math.pow(1 - c01(q * 3), 3);
      return { dy: 0.22 * (1 - e), scale: 1, glow: 0, alpha: 0.5 + 0.5 * e };
    }
    default: return NONE;
  }
}

/* --------------------------------- presets --------------------------------- */

export interface StylePreset {
  id: string;
  name: string;
  layout: LayoutId;
  effect: LyricEffectId;
  bg: 'cover' | 'red';
  font: string;
  typo: Typo;
}
export const MAX_PRESETS = 12;
export const MAX_PRESET_NAME = 30;

export function sanitizePreset(v: unknown, fontIds: string[]): StylePreset | null {
  const o = (v && typeof v === 'object' ? v : null) as Record<string, unknown> | null;
  if (!o) return null;
  const id = typeof o.id === 'string' && /^[a-z0-9-]{1,40}$/.test(o.id) ? o.id : null;
  const name = typeof o.name === 'string' ? o.name.replace(/\s+/g, ' ').trim().slice(0, MAX_PRESET_NAME) : '';
  if (!id || !name) return null;
  if (!isLayout(o.layout) || !isEffect(o.effect)) return null;
  if (o.bg !== 'cover' && o.bg !== 'red') return null;
  if (typeof o.font !== 'string' || !fontIds.includes(o.font)) return null;
  return { id, name, layout: o.layout, effect: o.effect, bg: o.bg, font: o.font, typo: sanitizeTypo(o.typo) };
}

export function sanitizePresets(v: unknown, fontIds: string[]): StylePreset[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: StylePreset[] = [];
  for (const item of v) {
    const p = sanitizePreset(item, fontIds);
    if (!p || seen.has(p.id)) continue;
    seen.add(p.id);
    out.push(p);
    if (out.length >= MAX_PRESETS) break;
  }
  return out;
}

/** Presets incluídos (não são guardados na conta). Usam só fontes existentes no projeto. */
export const BUILTIN_PRESETS: StylePreset[] = [
  { id: 'b-classico', name: 'Clássico', layout: 1, effect: 'soft', bg: 'cover', font: 'anton', typo: DEFAULT_TYPO },
  { id: 'b-palco', name: 'Palco', layout: 4, effect: 'pulse', bg: 'cover', font: 'montserrat', typo: { size: 100, spacing: 2, lineHeight: 125, upper: true } },
  { id: 'b-vertical', name: 'Vertical', layout: 3, effect: 'reveal', bg: 'cover', font: 'poppins', typo: { size: 105, spacing: 0, lineHeight: 125, upper: false } },
  { id: 'b-onda', name: 'Onda', layout: 2, effect: 'wave', bg: 'cover', font: 'playfair', typo: { size: 100, spacing: 1, lineHeight: 130, upper: false } },
];

/* ------------------------- restrições por entitlement ------------------------- */

export type StyleFeatures = Pick<PlanFeatures, 'typographyAdvanced' | 'effectsPremium' | 'premiumLayouts' | 'presets'>;

export interface EffectiveStyle { layout: LayoutId; effect: LyricEffectId; typo: Typo }

/** Valores efetivos: o que o plano não permite cai para o comportamento base (sem apagar o que o utilizador guardou). */
export function restrictStyle(s: EffectiveStyle, f: StyleFeatures): EffectiveStyle {
  return {
    layout: isPremiumLayout(s.layout) && !f.premiumLayouts ? 1 : s.layout,
    effect: isPremiumEffect(s.effect) && !f.effectsPremium ? 'soft' : s.effect,
    typo: f.typographyAdvanced ? s.typo : DEFAULT_TYPO,
  };
}

/** Um preset só pode ser aplicado por quem tem todas as funcionalidades de que ele depende. */
export function presetAllowed(p: StylePreset, f: StyleFeatures): boolean {
  if (isPremiumLayout(p.layout) && !f.premiumLayouts) return false;
  if (isPremiumEffect(p.effect) && !f.effectsPremium) return false;
  if (!isDefaultTypo(p.typo) && !f.typographyAdvanced) return false;
  return true;
}
