import { createContext, useContext } from 'react';
import { DEFAULT_TYPO, type LyricEffectId, type Typo } from '../../shared/style';

/** Efeito efetivo (já restrito ao plano) para os componentes da letra. */
export const EffectContext = createContext<LyricEffectId>('soft');
export const useEffectId = (): LyricEffectId => useContext(EffectContext);

/** Tipografia efetiva (já restrita ao plano); o Edit Letter desenha em canvas e não usa as variáveis CSS. */
export const TypoContext = createContext<Typo>(DEFAULT_TYPO);
