import { FPS } from './format';

export type VideoKind = 'avc' | 'vp9';
export type KindConfig = { kind: VideoKind; cfg: VideoEncoderConfig };

/**
 * Configurações de vídeo que o aparelho declara suportar, da melhor para a mais conservadora:
 * H.264 (compatível com tudo) e, se não houver, VP9 dentro do MP4 (o codificador por software existe em quase
 * todos os Chrome/Android, mesmo onde o H.264 em Full HD falha). Alguns telemóveis aceitam a configuração
 * mas falham ao codificar, por isso a exportação tenta a seguinte.
 */
export async function videoConfigs(w: number, h: number, bitrate: number, only?: VideoKind): Promise<KindConfig[]> {
  const out: KindConfig[] = [];
  const test = async (kind: VideoKind, cfg: VideoEncoderConfig) => {
    try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) out.push({ kind, cfg }); } catch { /* ignora */ }
  };
  const mbs = Math.ceil(w / 16) * Math.ceil(h / 16);
  if (only !== 'vp9') {
    const level = mbs <= 3600 ? '1f' : mbs <= 8192 ? '28' : '33';
    for (const hw of ['no-preference', 'prefer-software'] as const) {
      for (const profile of ['4200', '4d00', '6400']) {
        for (const lat of ['quality', 'realtime'] as const) {
          await test('avc', { codec: `avc1.${profile}${level}`, width: w, height: h, bitrate, framerate: FPS, latencyMode: lat, hardwareAcceleration: hw, avc: { format: 'avc' } });
        }
      }
    }
  }
  if (only !== 'avc') {
    const level = mbs <= 3600 ? '31' : '41';
    for (const lat of ['quality', 'realtime'] as const) {
      await test('vp9', { codec: `vp09.00.${level}.08`, width: w, height: h, bitrate, framerate: FPS, latencyMode: lat });
    }
  }
  return out;
}

export interface QualityCaps { avc: boolean; vp9: boolean }

/** O que este aparelho consegue codificar nesta resolução (sem exportar nada). */
export async function probeQuality(w: number, h: number): Promise<QualityCaps> {
  if (typeof VideoEncoder === 'undefined') return { avc: false, vp9: false };
  const bitrate = Math.round(w * h * FPS * 0.15);
  const [a, v] = await Promise.all([videoConfigs(w, h, bitrate, 'avc'), videoConfigs(w, h, bitrate, 'vp9')]);
  return { avc: a.length > 0, vp9: v.length > 0 };
}
