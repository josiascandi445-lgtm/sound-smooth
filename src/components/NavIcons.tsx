import type { ReactNode } from 'react';

/** Conjunto único de ícones de interface (traço de 1.75, cantos redondos). */
function I({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="1.15em" height="1.15em" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}
export const NIEditor = () => <I><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></I>;
export const NIMusic = () => <I><path d="M9 18V6l10-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" /></I>;
export const NILyrics = () => <I><path d="M4 6h16M4 11h10M4 16h16M4 21h8" /></I>;
export const NIFolder = () => <I><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></I>;
export const NIUser = () => <I><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></I>;
export const NICrown = () => <I><path d="M4 8l4 4 4-7 4 7 4-4-2 11H6z" /></I>;
export const NICard = () => <I><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18M7 15h3" /></I>;
export const NIGear = () => <I><circle cx="12" cy="12" r="3" /><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" /></I>;
export const NIShield = () => <I><path d="M12 3l8 3v6c0 4.5-3.2 7.9-8 9-4.8-1.1-8-4.5-8-9V6z" /><path d="M9 12l2 2 4-4" /></I>;
export const NISliders = () => <I><path d="M5 4v16M12 4v16M19 4v16" /><path d="M3 9h4M10 15h4M17 8h4" /></I>;
export const NIUpload = () => <I><path d="M12 16V4M7 9l5-5 5 5M4 20h16" /></I>;
export const NIRecord = () => <I><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" fill="currentColor" /></I>;
export const NIDownload = () => <I><path d="M12 4v12M7 11l5 5 5-5M4 20h16" /></I>;
export const NIOut = () => <I><path d="M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M16 8l4 4-4 4M20 12H9" /></I>;
export const NICheck = () => <I><path d="M5 12.5l4.5 4.5L19 7" /></I>;
export const NIClock = () => <I><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></I>;
export const NIPlay = () => <I><path d="M8 5l11 7-11 7z" fill="currentColor" /></I>;
export const NIPause = () => <I><path d="M8 5v14M16 5v14" strokeWidth="3" /></I>;
export const NIUsers = () => <I><circle cx="9" cy="8" r="3" /><path d="M3 20a6 6 0 0 1 12 0M16 5.5a3 3 0 0 1 0 5.5M18 20a5 5 0 0 0-2.5-4.3" /></I>;
export const NIActivity = () => <I><path d="M3 12h4l3-8 4 16 3-8h4" /></I>;
export const NIGrid = () => <I><rect x="4" y="4" width="7" height="7" rx="1" /><rect x="13" y="4" width="7" height="7" rx="1" /><rect x="4" y="13" width="7" height="7" rx="1" /><rect x="13" y="13" width="7" height="7" rx="1" /></I>;
export const NIAlert = () => <I><path d="M12 4l9 16H3z" /><path d="M12 10v4M12 17.5v.01" /></I>;
export const NIArrow = () => <I><path d="M5 12h14M13 6l6 6-6 6" /></I>;
export const NIBack = () => <I><path d="M19 12H5M11 6l-6 6 6 6" /></I>;
export const NIClose = () => <I><path d="M6 6l12 12M18 6L6 18" /></I>;
