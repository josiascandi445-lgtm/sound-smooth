// Fontes da LEGENDA (letra). O resto da interface usa sempre a fonte do sistema.
// Anton vem no projeto; Arial é do sistema; as restantes carregam do Google Fonts só quando escolhidas.
export interface LyricFont {
  id: string;
  label: string;
  /** nome da família CSS */
  family: string;
  /** parâmetro `family=` do Google Fonts; ausente = local/sistema */
  google?: string;
  fallback: string;
}

const SANS = "system-ui, 'Segoe UI', Roboto, Arial, sans-serif";
const SERIF = "Georgia, 'Times New Roman', serif";

export const LYRIC_FONTS: LyricFont[] = [
  { id: 'anton', label: 'Anton (padrão)', family: 'Anton', fallback: SANS },
  { id: 'arial', label: 'Arial', family: 'Arial', fallback: 'Helvetica, sans-serif' },
  { id: 'lato', label: 'Lato', family: 'Lato', google: 'Lato:wght@400', fallback: SANS },
  { id: 'montserrat', label: 'Montserrat', family: 'Montserrat', google: 'Montserrat:wght@400;800', fallback: SANS },
  { id: 'poppins', label: 'Poppins', family: 'Poppins', google: 'Poppins:wght@400', fallback: SANS },
  { id: 'roboto', label: 'Roboto', family: 'Roboto', google: 'Roboto:wght@400', fallback: SANS },
  { id: 'inter', label: 'Inter', family: 'Inter', google: 'Inter:wght@400', fallback: SANS },
  { id: 'opensans', label: 'Open Sans', family: 'Open Sans', google: 'Open+Sans:wght@400', fallback: SANS },
  { id: 'oswald', label: 'Oswald', family: 'Oswald', google: 'Oswald:wght@400', fallback: SANS },
  { id: 'bebas', label: 'Bebas Neue', family: 'Bebas Neue', google: 'Bebas+Neue', fallback: SANS },
  { id: 'raleway', label: 'Raleway', family: 'Raleway', google: 'Raleway:wght@400', fallback: SANS },
  { id: 'nunito', label: 'Nunito', family: 'Nunito', google: 'Nunito:wght@400', fallback: SANS },
  { id: 'patrick', label: 'Patrick Hand (manuscrita)', family: 'Patrick Hand', google: 'Patrick+Hand', fallback: '"Comic Sans MS", "Segoe Print", cursive' },
  { id: 'playfair', label: 'Playfair Display', family: 'Playfair Display', google: 'Playfair+Display:wght@400;800', fallback: SERIF },
];

export const DEFAULT_FONT_ID = 'anton';
const KEY = 'ss-lyric-font';

export const fontById = (id: string | null | undefined): LyricFont =>
  LYRIC_FONTS.find((f) => f.id === id) ?? LYRIC_FONTS[0];

/** pilha CSS completa, ex.: `"Lato", system-ui, sans-serif` */
export const fontStack = (f: LyricFont): string => `"${f.family}", ${f.fallback}`;

export function loadSavedFontId(): string {
  try { return fontById(localStorage.getItem(KEY)).id; } catch { return DEFAULT_FONT_ID; }
}
export function saveFontId(id: string): void {
  try { localStorage.setItem(KEY, id); } catch { /* sem armazenamento: só não se lembra */ }
}

const requested = new Set<string>();

/** Garante que a fonte está carregada (devolve false se não foi possível, ex.: sem internet). */
export async function ensureFont(f: LyricFont): Promise<boolean> {
  try {
    if (f.google && !requested.has(f.id)) {
      requested.add(f.id);
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = `https://fonts.googleapis.com/css2?family=${f.google}&display=swap`;
      document.head.appendChild(link);
    }
    if (f.id === 'arial') return true;
    if (f.google?.includes('800')) await document.fonts.load(`800 40px "${f.family}"`, 'AaBbÁãç');
    const faces = await document.fonts.load(`400 40px "${f.family}"`, 'AaBbÁãç');
    return faces.length > 0;
  } catch {
    return false;
  }
}
