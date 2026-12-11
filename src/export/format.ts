import { hasAudioWebCodecs } from './webcodecs';
import type { ExportQuality } from '../../shared/entitlements';

export const FPS = 30;
export const RATIO = { 1: 720 / 740, 2: 16 / 10 } as const;

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** A qualidade é o lado menor do vídeo: largura no Layout 01, altura no Layout 02. */
export function frameSize(layout: 1 | 2, quality: ExportQuality): { w: number; h: number } {
  return layout === 1
    ? { w: even(quality), h: even(quality / RATIO[1]) }
    : { w: even(quality * RATIO[2]), h: even(quality) };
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
