// Histórico local das músicas carregadas (só metadados + miniatura da capa; o áudio nunca é guardado).
// Fica em localStorage deste navegador: serve de atalho para retomar o trabalho, não é uma biblioteca na nuvem.
export interface HistoryItem { key: string; title: string; artist: string; cover: string | null; at: number; duration: number }

const KEY = 'ss-history';
const MAX = 30;

export function loadHistory(): HistoryItem[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as HistoryItem[];
    return Array.isArray(v) ? v.filter((x) => x && typeof x.key === 'string' && typeof x.title === 'string').slice(0, MAX) : [];
  } catch { return []; }
}

function save(list: HistoryItem[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX))); } catch { /* sem armazenamento: ignora */ }
}

export function clearHistory() { try { localStorage.removeItem(KEY); } catch { /* ignora */ } }

/** reduz a capa para uma miniatura pequena (JPEG ~96px) para não encher o armazenamento */
async function thumb(src: string): Promise<string | null> {
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const s = 96, c = document.createElement('canvas');
    c.width = s; c.height = s;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    const m = Math.min(img.naturalWidth, img.naturalHeight);
    ctx.drawImage(img, (img.naturalWidth - m) / 2, (img.naturalHeight - m) / 2, m, m, 0, 0, s, s);
    return c.toDataURL('image/jpeg', 0.7);
  } catch { return null; }
}

/** regista (ou sobe para o topo) uma música; devolve a lista atualizada */
export async function recordTrack(t: { title: string; artist: string; cover: string | null; duration: number }): Promise<HistoryItem[]> {
  const key = `${t.title}|${t.artist}|${Math.round(t.duration || 0)}`.toLowerCase();
  const prev = loadHistory();
  const old = prev.find((x) => x.key === key);
  const cover = t.cover ? await thumb(t.cover) : null;
  const item: HistoryItem = { key, title: t.title, artist: t.artist, cover: cover ?? old?.cover ?? null, at: Date.now(), duration: t.duration || 0 };
  const next = [item, ...prev.filter((x) => x.key !== key)];
  save(next);
  return next;
}
