// Efeitos de preenchimento da legenda.
export type LyricEffect = 'normal' | 'soft' | 'fluid';

export const LYRIC_EFFECTS: { id: LyricEffect; label: string; hint: string }[] = [
  { id: 'normal', label: 'Normal', hint: 'Preenche as palavras sem movimento' },
  { id: 'soft', label: 'Soft', hint: 'A palavra sobe um pouco ao ser preenchida' },
  { id: 'fluid', label: 'Fluid', hint: 'Preenchimento contínuo que segue a voz' },
];

const KEY = 'ss-lyric-effect';
export const DEFAULT_EFFECT: LyricEffect = 'soft';

export const loadSavedEffect = (): LyricEffect => {
  try {
    const v = localStorage.getItem(KEY);
    return LYRIC_EFFECTS.some((e) => e.id === v) ? (v as LyricEffect) : DEFAULT_EFFECT;
  } catch { return DEFAULT_EFFECT; }
};
export const saveEffect = (e: LyricEffect): void => {
  try { localStorage.setItem(KEY, e); } catch { /* sem armazenamento */ }
};
