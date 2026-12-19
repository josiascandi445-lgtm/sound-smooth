// Efeitos de preenchimento da legenda.
import { DEFAULT_TYPO, isEffect, sanitizeTypo, type LyricEffectId, type Typo } from '../../shared/style';
export type LyricEffect = LyricEffectId;

export const LYRIC_EFFECTS: { id: LyricEffect; label: string; hint: string }[] = [
  { id: 'normal', label: 'Normal', hint: 'Preenche as palavras sem movimento' },
  { id: 'soft', label: 'Soft', hint: 'A palavra sobe um pouco ao ser preenchida' },
  { id: 'fluid', label: 'Fluid', hint: 'Preenchimento contínuo que segue a voz' },
];

/** Efeitos exclusivos VIP (permissão `effectsPremium`). */
export const PREMIUM_LYRIC_EFFECTS: { id: LyricEffect; label: string; hint: string }[] = [
  { id: 'wave', label: 'Onda', hint: 'Cada palavra sobe e desce ao ser cantada' },
  { id: 'pulse', label: 'Pulso', hint: 'A palavra cresce e brilha ao ritmo da voz' },
  { id: 'reveal', label: 'Revelar', hint: 'As palavras sobem para o lugar e acendem' },
  { id: 'editletter', label: 'Edit Letter', hint: 'Tipografia cinética a ecrã inteiro: palavras gigantes e letras que se editam ao ritmo da música' },
  { id: 'editstar', label: 'Edit Star', hint: 'Frases que se empilham em onda sobre um painel que nasce de uma estrela' },
  { id: 'cartoon', label: 'Cartoon Singing', hint: 'Um boneco desenhado à mão canta a letra: boca, olhos e mãos seguem a música' },
  { id: 'mediaedit', label: 'Media Edit', hint: 'A letra aparece palavra a palavra como comentário num cartão sobre a capa desfocada' },
  { id: 'smartmove', label: 'Movimento Inteligente', hint: 'Palavras que voam, rodam e assentam sobre cenários que mudam por secções' },
  { id: 'smartbg', label: 'Fundo Inteligente', hint: 'O fundo alterna entre preto e papel claro nos momentos de destaque da letra' },
];

export const ALL_LYRIC_EFFECTS = [...LYRIC_EFFECTS, ...PREMIUM_LYRIC_EFFECTS];

const KEY = 'ss-lyric-effect';
export const DEFAULT_EFFECT: LyricEffect = 'soft';

export const loadSavedEffect = (): LyricEffect => {
  try {
    const v = localStorage.getItem(KEY);
    return isEffect(v) ? v : DEFAULT_EFFECT;
  } catch { return DEFAULT_EFFECT; }
};
export const saveEffect = (e: LyricEffect): void => {
  try { localStorage.setItem(KEY, e); } catch { /* sem armazenamento */ }
};


const TYPO_KEY = 'ss-typo';
export const loadSavedTypo = (): Typo => {
  try { const v = localStorage.getItem(TYPO_KEY); return v ? sanitizeTypo(JSON.parse(v)) : DEFAULT_TYPO; } catch { return DEFAULT_TYPO; }
};
export const saveTypo = (t: Typo): void => {
  try { localStorage.setItem(TYPO_KEY, JSON.stringify(t)); } catch { /* sem armazenamento */ }
};
