// Acesso tipado ao WebCodecs de ÁUDIO. O lib.dom do TypeScript 5.6 ainda não o declara, por isso
// usamos tipos locais e globalThis (funciona igual com versões mais novas do TypeScript).
export interface AudioEncCfg { codec: string; sampleRate: number; numberOfChannels: number; bitrate?: number }
export interface AudioEnc {
  readonly state: string;
  readonly encodeQueueSize: number;
  configure(cfg: AudioEncCfg): void;
  encode(data: AudioDataLike): void;
  flush(): Promise<void>;
  close(): void;
}
export interface AudioDataLike { close(): void }
export interface AudioDataInit {
  format: 'f32-planar';
  sampleRate: number;
  numberOfFrames: number;
  numberOfChannels: number;
  timestamp: number;
  data: Float32Array;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyChunk = any;
interface EncInit { output: (chunk: AnyChunk, meta?: AnyChunk) => void; error: (e: Error) => void }

interface G {
  AudioEncoder?: { new (init: EncInit): AudioEnc; isConfigSupported(cfg: AudioEncCfg): Promise<{ supported?: boolean }> };
  AudioData?: new (init: AudioDataInit) => AudioDataLike;
}
const g = globalThis as unknown as G;

export const hasAudioWebCodecs = (): boolean => typeof g.AudioEncoder !== 'undefined' && typeof g.AudioData !== 'undefined';

export async function audioConfigSupported(cfg: AudioEncCfg): Promise<boolean> {
  if (!g.AudioEncoder) return false;
  return !!(await g.AudioEncoder.isConfigSupported(cfg).catch(() => ({ supported: false }))).supported;
}
export function newAudioEncoder(init: EncInit): AudioEnc {
  if (!g.AudioEncoder) throw new Error('AudioEncoder indisponível');
  return new g.AudioEncoder(init);
}
export function newAudioData(init: AudioDataInit): AudioDataLike {
  if (!g.AudioData) throw new Error('AudioData indisponível');
  return new g.AudioData(init);
}
