import { hasAudioWebCodecs } from './webcodecs';
import type { ExportQuality } from '../../shared/entitlements';
import type { LayoutId } from '../../shared/style';

export const FPS = 30;
export const RATIO = { 1: 720 / 740, 2: 16 / 10, 3: 9 / 16, 4: 16 / 9 } as const;

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/**
 * A qualidade é o lado menor do vídeo: a largura nos layouts 01 e 03 (verticais), a altura nos 02 e 04.
 * Ex.: Layout 03 a 1080 → 1080×1920.
 */
export function frameSize(layout: LayoutId, quality: ExportQuality): { w: number; h: number } {
  return layout === 1 || layout === 3
    ? { w: even(quality), h: even(quality / RATIO[layout]) }
    : { w: even(quality * RATIO[layout]), h: even(quality) };
}

export function exportSupport(): { ok: boolean; reason?: string } {
  if (typeof VideoEncoder === 'undefined' || !hasAudioWebCodecs()) {
    return {
      ok: false,
      reason: 'Este browser não suporta exportação MP4 (WebCodecs). Use o Chrome ou o Edge mais recentes (no computador ou no Android).',
    };
  }
  return { ok: true };
}
