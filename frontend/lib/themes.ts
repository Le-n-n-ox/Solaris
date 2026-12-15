/** Site themes. CSS variables per theme live in app/globals.css (html[data-theme="…"]). */
export const THEMES = [
  { id: 'forest', label: 'Forest', bg: '#04100a', panel: '#08180f', accent: '#c8f542', accent2: '#5eead4' },
  { id: 'midnight', label: 'Midnight', bg: '#060a18', panel: '#0b1226', accent: '#6ea8ff', accent2: '#a78bfa' },
  { id: 'solar', label: 'Solar', bg: '#120c03', panel: '#1a1206', accent: '#ffb020', accent2: '#ff8a3d' },
  { id: 'ocean', label: 'Ocean', bg: '#03141a', panel: '#06202a', accent: '#35d3ff', accent2: '#5eead4' },
  { id: 'dusk', label: 'Dusk', bg: '#12060f', panel: '#1c0a18', accent: '#ff6bd6', accent2: '#ffb86b' },
  { id: 'graphite', label: 'Graphite', bg: '#0b0b0d', panel: '#141418', accent: '#f5c518', accent2: '#9ad1ff' },
] as const;

export type ThemeId = (typeof THEMES)[number]['id'];
export const THEME_KEY = 'solaris-theme';
export const THEME_EVENT = 'solaris-theme';
export const DEFAULT_THEME: ThemeId = 'forest';

export function isThemeId(v: unknown): v is ThemeId {
  return THEMES.some((t) => t.id === v);
}

type Resolved = { accent: string; accent2: string; accentHex: string; accent2Hex: string; muted: string };
let cache: Resolved | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener(THEME_EVENT, () => {
    cache = null;
  });
}

/** Resolved colours for canvas drawing (cached; refreshed when the theme changes). `accent` is "r,g,b". */
export function themeColors(): Resolved {
  if (typeof document === 'undefined') {
    return { accent: '200,245,66', accent2: '94,234,212', accentHex: '#c8f542', accent2Hex: '#5eead4', muted: '#8fa597' };
  }
  if (cache === null) {
    const cs = getComputedStyle(document.documentElement);
    const rgb = (n: string): string => cs.getPropertyValue(n).trim().split(/\s+/).join(',') || '200,245,66';
    cache = {
      accent: rgb('--accent-rgb'),
      accent2: rgb('--accent2-rgb'),
      accentHex: cs.getPropertyValue('--c-accent').trim() || '#c8f542',
      accent2Hex: cs.getPropertyValue('--c-accent2').trim() || '#5eead4',
      muted: cs.getPropertyValue('--c-muted').trim() || '#8fa597',
    };
  }
  return cache;
}
