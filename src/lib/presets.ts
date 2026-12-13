import { LYRIC_FONTS } from './fonts';
import { sanitizePresets, type StylePreset } from '../../shared/style';

const KEY = 'ss-presets';
const IDS = LYRIC_FONTS.map((f) => f.id);

export const loadSavedPresets = (): StylePreset[] => {
  try { const v = localStorage.getItem(KEY); return v ? sanitizePresets(JSON.parse(v), IDS) : []; } catch { return []; }
};
export const savePresetsLocal = (p: StylePreset[]): void => {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* sem armazenamento */ }
};
export const newPresetId = (): string => `u-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
