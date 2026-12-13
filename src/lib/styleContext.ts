import { createContext, useContext } from 'react';
import type { LyricEffectId } from '../../shared/style';

/** Efeito efetivo (já restrito ao plano) para os componentes da letra. */
export const EffectContext = createContext<LyricEffectId>('soft');
export const useEffectId = (): LyricEffectId => useContext(EffectContext);
