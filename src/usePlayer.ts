import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Track } from './types';
import { checkFile, guessFromFilename } from './lib/audioFormats';
import { readTags } from './lib/metadata';
import { parseLrc, plainToLines } from './lib/lrc';
import { DEFAULT_PALETTE, extractPalette } from './lib/palette';
import { fetchCover, lookupTrack } from './lib/providers';
import { withWordTimings } from './lib/wordSync';

const newId = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

export function usePlayer(onNotice: (msg: string) => void) {
  const audio = useMemo(() => {
    const a = new Audio();
    a.preload = 'auto';
    return a;
  }, []);

  const [tracks, setTracks] = useState<Track[]>([]);
  const [index, setIndex] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(1);
  const [muted, setMuted] = useState(false);

  const tracksRef = useRef(tracks);
  const indexRef = useRef(index);
  const shouldPlay = useRef(false);
  const noticeRef = useRef(onNotice);
  tracksRef.current = tracks;
  indexRef.current = index;
  noticeRef.current = onNotice;

  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);

  const current: Track | null = tracks[index] ?? null;

  const updateTrack = useCallback((id: string, patch: Partial<Track>) => {
    setTracks((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }, []);

  /* ---------- Web Audio: analisador para a intensidade do fundo ---------- */
  const ensureGraph = useCallback(() => {
    try {
      if (!ctxRef.current) {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new Ctx();
        const src = ctx.createMediaElementSource(audio);
        const an = ctx.createAnalyser();
        an.fftSize = 256;
        an.smoothingTimeConstant = 0.7;
        src.connect(an);
        an.connect(ctx.destination);
        ctxRef.current = ctx;
        analyserRef.current = an;
      }
      if (ctxRef.current.state === 'suspended') void ctxRef.current.resume();
    } catch {
      /* sem analisador: a reprodução continua normalmente */
    }
  }, [audio]);

  const play = useCallback(() => {
    if (!audio.src) return;
    ensureGraph();
    audio.play().catch(() => setPlaying(false));
  }, [audio, ensureGraph]);

  const pause = useCallback(() => audio.pause(), [audio]);
  const toggle = useCallback(() => (audio.paused ? play() : pause()), [audio, play, pause]);

  const seek = useCallback(
    (t: number) => {
      const max = Number.isFinite(audio.duration) ? audio.duration : t;
      audio.currentTime = Math.max(0, Math.min(max, t));
      setTime(audio.currentTime);
    },
    [audio],
  );
  const seekBy = useCallback((d: number) => seek(audio.currentTime + d), [audio, seek]);

  const playIndex = useCallback((i: number) => {
    if (i < 0 || i >= tracksRef.current.length) return;
    shouldPlay.current = true;
    if (i === indexRef.current) {
      play();
      return;
    }
    setIndex(i);
  }, [play]);

  const next = useCallback(() => {
    if (indexRef.current < tracksRef.current.length - 1) playIndex(indexRef.current + 1);
    else seek(0);
  }, [playIndex, seek]);

  const prev = useCallback(() => {
    if (audio.currentTime > 3 || indexRef.current <= 0) seek(0);
    else playIndex(indexRef.current - 1);
  }, [audio, playIndex, seek]);

  const setVolume = useCallback(
    (v: number) => {
      audio.volume = v;
      audio.muted = v === 0;
      setVolumeState(v);
      setMuted(v === 0);
    },
    [audio],
  );
  const toggleMute = useCallback(() => {
    audio.muted = !audio.muted;
    setMuted(audio.muted);
  }, [audio]);

  /* ---------- Carregar a faixa atual ---------- */
  useEffect(() => {
    if (!current) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      setTime(0);
      setDuration(0);
      return;
    }
    audio.src = current.url;
    audio.load();
    setTime(0);
    setDuration(current.duration || 0);
    if (shouldPlay.current) play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id]);

  /* ---------- Eventos do elemento <audio> ---------- */
  useEffect(() => {
    const on = (name: string, fn: () => void) => {
      audio.addEventListener(name, fn);
      return () => audio.removeEventListener(name, fn);
    };
    const offs = [
      on('play', () => setPlaying(true)),
      on('pause', () => setPlaying(false)),
      on('timeupdate', () => setTime(audio.currentTime)),
      on('seeked', () => setTime(audio.currentTime)),
      on('loadedmetadata', () => {
        if (Number.isFinite(audio.duration)) setDuration(audio.duration);
      }),
      on('durationchange', () => {
        if (Number.isFinite(audio.duration)) setDuration(audio.duration);
      }),
      on('ended', () => {
        if (indexRef.current < tracksRef.current.length - 1) playIndex(indexRef.current + 1);
        else setPlaying(false);
      }),
      on('error', () => {
        const t = tracksRef.current[indexRef.current];
        if (!t) return;
        const msg = `Não foi possível reproduzir "${t.title}". O ficheiro pode estar corrompido ou usar um codec que este browser não suporta.`;
        updateTrack(t.id, { error: msg });
        noticeRef.current(msg);
        if (indexRef.current < tracksRef.current.length - 1) playIndex(indexRef.current + 1);
      }),
    ];
    return () => offs.forEach((f) => f());
  }, [audio, playIndex, updateTrack]);

  /* ---------- Tempo suave + intensidade (--energy) enquanto toca ---------- */
  useEffect(() => {
    const root = document.documentElement;
    if (!playing) {
      root.style.setProperty('--energy', '0');
      return;
    }
    let raf = 0;
    let smooth = 0;
    const tick = () => {
      setTime(audio.currentTime);
      const an = analyserRef.current;
      if (an) {
        const buf = new Uint8Array(an.frequencyBinCount);
        an.getByteFrequencyData(buf);
        let s = 0;
        for (let i = 0; i < 6; i++) s += buf[i];
        smooth = smooth * 0.82 + (s / 6 / 255) * 0.18;
        root.style.setProperty('--energy', smooth.toFixed(3));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, audio]);

  /* ---------- Controlos do sistema (ecrã de bloqueio, teclas multimédia) ---------- */
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    if (!current) {
      ms.metadata = null;
      return;
    }
    ms.metadata = new MediaMetadata({
      title: current.title,
      artist: current.artist,
      album: current.album,
      artwork: current.cover ? [{ src: current.cover }] : [],
    });
    ms.setActionHandler('play', play);
    ms.setActionHandler('pause', pause);
    ms.setActionHandler('previoustrack', prev);
    ms.setActionHandler('nexttrack', next);
    ms.setActionHandler('seekbackward', () => seekBy(-10));
    ms.setActionHandler('seekforward', () => seekBy(10));
  }, [current?.id, current?.cover, current?.title, current?.artist, play, pause, prev, next, seekBy]);

  /* ---------- Enriquecimento: capa, paleta, letra, identificação ---------- */
  const enrich = useCallback(
    async (t: Track) => {
      const patch = (p: Partial<Track>) => updateTrack(t.id, p);
      if (t.cover) extractPalette(t.cover).then((palette) => patch({ palette })).catch(() => {});

      const needCover = !t.cover;
      const needLyrics = t.lyrics.length === 0;
      if (!needCover && !needLyrics && t.tagged) {
        patch({ lookup: 'done' });
        return;
      }

      patch({ lookup: 'loading' });
      const res = await lookupTrack({
        title: t.title,
        artist: t.artist,
        album: t.album,
        duration: t.duration,
        fromFilename: !t.tagged,
      });
      if (!res) {
        patch({ lookup: 'unavailable' });
        return;
      }

      const upd: Partial<Track> = { lookup: 'done' };
      if (!t.tagged) {
        if (res.title) upd.title = res.title;
        if (res.artist) upd.artist = res.artist;
        if (res.album) upd.album = res.album;
      }
      if (needLyrics) {
        const synced = res.syncedLyrics ? parseLrc(res.syncedLyrics) : [];
        if (synced.length) {
          Object.assign(upd, { lyrics: withWordTimings(synced, true), synced: true, lyricsSource: 'lrclib' });
        } else if (res.plainLyrics) {
          const plain = plainToLines(res.plainLyrics);
          if (plain.length) Object.assign(upd, { lyrics: plain, synced: false, lyricsSource: 'lrclib' });
        }
      }
      if (needCover && res.coverUrl) {
        const blobUrl = await fetchCover(res.coverUrl);
        if (blobUrl) {
          upd.cover = blobUrl;
          upd.palette = await extractPalette(blobUrl).catch(() => DEFAULT_PALETTE);
        }
      }
      patch(upd);
    },
    [updateTrack],
  );

  /* ---------- Adicionar ficheiros ---------- */
  const addFiles = useCallback(
    async (files: File[]): Promise<string[]> => {
      const errors: string[] = [];
      const created: Track[] = [];
      for (const file of files) {
        const check = checkFile(file);
        if (!check.ok) {
          errors.push(check.reason);
          continue;
        }
        const tags = await readTags(file);
        const guess = guessFromFilename(file.name);
        const tagged = Boolean(tags.title);
        created.push({
          id: newId(),
          file,
          url: URL.createObjectURL(file),
          title: tags.title ?? guess.title,
          artist: tags.artist ?? (tagged ? '' : guess.artist),
          album: tags.album ?? '',
          tagged,
          duration: tags.duration ?? 0,
          cover: tags.cover ? URL.createObjectURL(tags.cover) : null,
          palette: DEFAULT_PALETTE,
          lyrics: withWordTimings(tags.lyrics ?? [], tags.synced ?? false),
          synced: tags.synced ?? false,
          lyricsSource: tags.lyrics?.length ? 'file' : 'none',
          offset: 0,
          lookup: 'idle',
        });
      }
      if (!created.length) return errors;
      if (indexRef.current < 0) shouldPlay.current = true;
      setTracks((prev) => [...prev, ...created]);
      setIndex((i) => (i < 0 ? 0 : i));
      created.forEach((t) => void enrich(t));
      return errors;
    },
    [enrich],
  );

  const retryLookup = useCallback(
    (id: string) => {
      const t = tracksRef.current.find((x) => x.id === id);
      if (t) void enrich({ ...t, lyrics: t.synced ? t.lyrics : [], cover: t.cover });
    },
    [enrich],
  );

  const removeTrack = useCallback(
    (id: string) => {
      const list = tracksRef.current;
      const i = list.findIndex((t) => t.id === id);
      if (i < 0) return;
      URL.revokeObjectURL(list[i].url);
      if (list[i].cover?.startsWith('blob:')) URL.revokeObjectURL(list[i].cover!);
      const remaining = list.length - 1;
      setTracks(list.filter((t) => t.id !== id));
      if (remaining === 0) setIndex(-1);
      else if (i < indexRef.current) setIndex(indexRef.current - 1);
      else if (i === indexRef.current) setIndex(Math.min(i, remaining - 1));
    },
    [],
  );

  return {
    audio,
    tracks,
    index,
    current,
    playing,
    time,
    duration: duration || current?.duration || 0,
    volume,
    muted,
    addFiles,
    updateTrack,
    retryLookup,
    removeTrack,
    playIndex,
    toggle,
    play,
    pause,
    seek,
    seekBy,
    next,
    prev,
    setVolume,
    toggleMute,
  };
}

export type Player = ReturnType<typeof usePlayer>;
