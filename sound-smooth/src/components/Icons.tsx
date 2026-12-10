import type { ReactNode } from 'react';

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true">
      {children}
    </svg>
  );
}

export const IconPlay = () => <Svg><path d="M8 5v14l11-7z" /></Svg>;
export const IconPause = () => <Svg><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></Svg>;
export const IconPrev = () => <Svg><path d="M6 5h2v14H6zM20 5v14L9 12z" /></Svg>;
export const IconNext = () => <Svg><path d="M16 5h2v14h-2zM4 5v14l11-7z" /></Svg>;
export const IconBack10 = () => (
  <Svg>
    <path d="M12 5V2L7 6l5 4V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z" />
    <text x="12" y="16.2" fontSize="6.5" fontWeight="700" textAnchor="middle" fill="currentColor">10</text>
  </Svg>
);
export const IconFwd10 = () => (
  <Svg>
    <g transform="translate(24 0) scale(-1 1)"><path d="M12 5V2L7 6l5 4V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z" /></g>
    <text x="12" y="16.2" fontSize="6.5" fontWeight="700" textAnchor="middle" fill="currentColor">10</text>
  </Svg>
);
export const IconVolume = () => (
  <Svg>
    <path d="M4 9v6h4l5 4V5L8 9z" />
    <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" {...S} />
  </Svg>
);
export const IconMute = () => (
  <Svg>
    <path d="M4 9v6h4l5 4V5L8 9z" />
    <path d="M16 9l5 6M21 9l-5 6" {...S} />
  </Svg>
);
export const IconUpload = () => <Svg><path d="M12 16V4m0 0L7 9m5-5 5 5M5 20h14" {...S} /></Svg>;
export const IconList = () => <Svg><path d="M4 6h16M4 12h16M4 18h10" {...S} /></Svg>;
export const IconLyrics = () => <Svg><path d="M4 6h16M4 11h10M4 16h16M4 21h8" {...S} /></Svg>;
export const IconRecord = () => <Svg><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" {...S} /></Svg>;
export const IconEyeOff = () => (
  <Svg>
    <path d="M3 3l18 18M10.6 6.1A9 9 0 0 1 12 6c5 0 9 6 9 6a15 15 0 0 1-3 3.5M6.5 7.5A15 15 0 0 0 3 12s4 6 9 6c1.2 0 2.3-.3 3.3-.7" {...S} />
  </Svg>
);
export const IconClose = () => <Svg><path d="M6 6l12 12M18 6 6 18" {...S} /></Svg>;
export const IconTrash = () => <Svg><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" {...S} /></Svg>;
export const IconDownload = () => <Svg><path d="M12 4v12m0 0-5-5m5 5 5-5M5 20h14" {...S} /></Svg>;
