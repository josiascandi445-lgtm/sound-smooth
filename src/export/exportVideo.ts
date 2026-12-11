import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import type { Track } from '../types';
import type { ExportQuality } from '../../shared/entitlements';
import { createScene } from './renderer';
import { FPS, frameSize, exportSupport } from './format';
import type { LyricEffect } from '../lib/effects';
import { ensureFont, fontStack, type LyricFont } from '../lib/fonts';
import { audioConfigSupported, newAudioData, newAudioEncoder, type AudioEncCfg } from './webcodecs';

export interface ExportOptions {
  track: Track;
  layout: 1 | 2;
  palette: string[];
  quality: ExportQuality;
  lyricFont: LyricFont;
  effect: LyricEffect;
  /** avisos não fatais (ex.: áudio em Opus) */
  onNotice?: (msg: string) => void;
  start: number;
  end: number;
  showControls: boolean;
  volume: number;
  onProgress: (fraction: number, stage: string) => void;
  signal: AbortSignal;
}

const sleep = (ms = 0) => new Promise((r) => setTimeout(r, ms));

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('Falha ao carregar imagem'));
    img.src = src;
  });
}

/**
 * Lista de configurações H.264 que o aparelho declara suportar, da melhor para a mais conservadora.
 * Alguns telemóveis aceitam a configuração mas falham ao codificar; por isso a exportação tenta a seguinte.
 */
async function videoConfigs(w: number, h: number, bitrate: number): Promise<VideoEncoderConfig[]> {
  const mbs = Math.ceil(w / 16) * Math.ceil(h / 16);
  const level = mbs <= 3600 ? '1f' : mbs <= 8192 ? '28' : '33';
  const out: VideoEncoderConfig[] = [];
  for (const hw of ['no-preference', 'prefer-software'] as const) {
    for (const profile of ['4200', '4d00', '6400']) {
      for (const lat of ['quality', 'realtime'] as const) {
        const cfg: VideoEncoderConfig = {
          codec: `avc1.${profile}${level}`,
          width: w,
          height: h,
          bitrate,
          framerate: FPS,
          latencyMode: lat,
          hardwareAcceleration: hw,
          avc: { format: 'avc' },
        };
        try {
          if ((await VideoEncoder.isConfigSupported(cfg)).supported) out.push(cfg);
        } catch { /* ignora */ }
      }
    }
  }
  if (!out.length) throw new Error(`Este aparelho não consegue codificar H.264 em ${w}×${h}. Tente a qualidade 720.`);
  return out;
}

/** Intensidade (0..1) por frame a partir dos graves do áudio, para animar o fundo como no reprodutor. */
function energySeries(ch: Float32Array, sr: number, startSample: number, frames: number): Float32Array {
  const perFrame = sr / FPS;
  const sumsq = new Float64Array(frames);
  const cnt = new Uint32Array(frames);
  let lp = 0;
  const total = Math.min(ch.length - startSample, Math.ceil(frames * perFrame));
  for (let j = 0; j < total; j++) {
    lp += 0.02 * (ch[startSample + j] - lp);
    const f = Math.floor(j / perFrame);
    if (f >= frames) break;
    sumsq[f] += lp * lp;
    cnt[f]++;
  }
  const rms = Array.from(sumsq, (s, i) => Math.sqrt(s / Math.max(1, cnt[i])));
  const sorted = [...rms].sort((a, b) => a - b);
  const p95 = sorted[Math.floor(sorted.length * 0.95)] || 1e-6;
  const out = new Float32Array(frames);
  let s = 0;
  for (let i = 0; i < frames; i++) {
    s = s * 0.82 + Math.min(1, rms[i] / p95) * 0.18;
    out[i] = s * 0.55;
  }
  return out;
}

export async function exportMp4(o: ExportOptions): Promise<Blob> {
  const sup = exportSupport();
  if (!sup.ok) throw new Error(sup.reason);

  const { w, h } = frameSize(o.layout, o.quality);
  const dur = o.end - o.start;
  if (dur < 1) throw new Error('O intervalo a exportar tem de ter pelo menos 1 segundo.');
  const frames = Math.round(dur * FPS);

  o.onProgress(0, 'A carregar a fonte e as imagens…');
  if (!(await ensureFont(o.lyricFont))) throw new Error(`Não foi possível carregar a fonte ${o.lyricFont.label}. Verifique a ligação à internet ou escolha Anton ou Arial.`);
  await document.fonts.ready;
  const [cover, logo] = await Promise.all([
    o.track.cover ? loadImage(o.track.cover).catch(() => null) : Promise.resolve(null),
    loadImage('/logo.png').catch(() => null),
  ]);

  o.onProgress(0.02, 'A descodificar o áudio…');
  const decoder = new OfflineAudioContext(2, 1, 48000);
  const audio = await decoder.decodeAudioData(await o.track.file.arrayBuffer());
  const sr = audio.sampleRate;
  const ch0 = audio.getChannelData(0);
  const ch1 = audio.numberOfChannels > 1 ? audio.getChannelData(1) : ch0;
  const startSample = Math.round(o.start * sr);
  const endSample = Math.min(ch0.length, Math.round(o.end * sr));
  const energy = energySeries(ch0, sr, startSample, frames);

  const bitrate = Math.round(w * h * FPS * 0.15);
  const vcfgs = await videoConfigs(w, h, bitrate);
  // AAC é o ideal (compatível com tudo). Alguns telemóveis só codificam Opus: usa-se como alternativa.
  let acfg: AudioEncCfg = { codec: 'mp4a.40.2', sampleRate: sr, numberOfChannels: 2, bitrate: 160_000 };
  let audioCodec: 'aac' | 'opus' = 'aac';
  if (!(await audioConfigSupported(acfg))) {
    const opus: AudioEncCfg = { codec: 'opus', sampleRate: 48000, numberOfChannels: 2, bitrate: 128_000 };
    if (sr === 48000 && (await audioConfigSupported(opus))) {
      acfg = opus;
      audioCodec = 'opus';
      o.onNotice?.('Este aparelho não codifica AAC; o áudio foi gravado em Opus. O vídeo toca no Chrome, VLC e na maioria das galerias, mas algumas apps (ex.: redes sociais) podem pedir para converter.');
    } else {
      throw new Error('Este aparelho não consegue codificar áudio (AAC nem Opus). Experimente o Chrome ou o Edge mais recentes.');
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const scene = createScene(canvas, {
    layout: o.layout,
    width: w,
    height: h,
    palette: o.palette,
    title: o.track.title,
    artist: o.track.artist,
    cover,
    logo,
    lyrics: o.track.synced ? o.track.lyrics : [],
    synced: o.track.synced,
    offset: o.track.offset,
    showControls: o.showControls,
    volume: o.volume,
    trackDuration: o.track.duration || audio.duration,
    lyricFont: fontStack(o.lyricFont),
    effect: o.effect,
  });

  // Em telemóveis o ecrã a apagar pausa a exportação: pede ao sistema para o manter ligado.
  let wake: { release(): Promise<void> } | null = null;
  try { wake = (await (navigator as unknown as { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen')) ?? null; } catch { /* não suportado */ }

  const attempt = async (vcfg: VideoEncoderConfig): Promise<Blob> => {
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width: w, height: h },
    audio: { codec: audioCodec, numberOfChannels: 2, sampleRate: sr },
    fastStart: 'in-memory',
  });

  let fatal: Error | null = null;
  const venc = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => { fatal = e; },
  });
  const aenc = newAudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (e) => { fatal = e; },
  });
  venc.configure(vcfg);
  aenc.configure(acfg);

  let audioPos = startSample;
  const feedAudio = (untilSec: number) => {
    const target = Math.min(endSample, startSample + Math.round(untilSec * sr));
    while (audioPos < target) {
      const n = Math.min(4096, target - audioPos);
      const data = new Float32Array(n * 2);
      data.set(ch0.subarray(audioPos, audioPos + n), 0);
      data.set(ch1.subarray(audioPos, audioPos + n), n);
      const ad = newAudioData({
        format: 'f32-planar',
        sampleRate: sr,
        numberOfFrames: n,
        numberOfChannels: 2,
        timestamp: Math.round(((audioPos - startSample) / sr) * 1e6),
        data,
      });
      aenc.encode(ad);
      ad.close();
      audioPos += n;
    }
  };

  try {
    for (let i = 0; i < frames; i++) {
      if (o.signal.aborted) throw new DOMException('Exportação cancelada', 'AbortError');
      if (fatal) throw fatal;

      scene.draw(o.start + i / FPS, energy[i]);
      const vf = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      venc.encode(vf, { keyFrame: i % (FPS * 2) === 0 });
      vf.close();
      feedAudio((i + 1) / FPS + 0.25);

      if (i % 4 === 0) {
        o.onProgress(0.05 + 0.9 * (i / frames), `A gerar vídeo… ${Math.round((i / frames) * 100)}%`);
        await sleep();
      }
      while (venc.encodeQueueSize > 6 || aenc.encodeQueueSize > 40) await sleep(2);
    }
    feedAudio(dur + 1);
    o.onProgress(0.96, 'A finalizar o ficheiro…');
    await venc.flush();
    await aenc.flush();
    if (fatal) throw fatal;
    muxer.finalize();
    o.onProgress(1, 'Concluído');
    return new Blob([muxer.target.buffer], { type: 'video/mp4' });
  } finally {
    try { if (venc.state !== 'closed') venc.close(); } catch { /* já fechado */ }
    try { if (aenc.state !== 'closed') aenc.close(); } catch { /* já fechado */ }
  }
  };

  try {
  // Tenta as configurações por ordem; só desiste quando todas falharem (a mensagem inclui a causa real).
  let last: unknown = null;
  for (let i = 0; i < vcfgs.length; i++) {
    try {
      return await attempt(vcfgs[i]);
    } catch (e) {
      if ((e as Error).name === 'AbortError' || o.signal.aborted) throw e;
      last = e;
      o.onProgress(0, 'A tentar outro modo de codificação…');
    }
  }
  const why = last instanceof Error ? `${last.name}: ${last.message}` : String(last);
  throw new Error(`Não foi possível codificar o vídeo neste aparelho (${w}×${h}). Causa: ${why}`);
  } finally {
    void wake?.release().catch(() => {});
  }
}
