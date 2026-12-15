/** Site themes. CSS variables per theme live in app/globals.css (html[data-theme="…"]). */
export const THEMES = [
  { id: 'forest', light: { bg: '#f1f7e9', panel: '#ffffff', accent: '#3d7a05', accent2: '#0f766e' }, label: 'Forest', bg: '#04100a', panel: '#08180f', accent: '#c8f542', accent2: '#5eead4' },
  { id: 'midnight', light: { bg: '#f1f4ff', panel: '#ffffff', accent: '#2457d6', accent2: '#6d3fd1' }, label: 'Midnight', bg: '#060a18', panel: '#0b1226', accent: '#6ea8ff', accent2: '#a78bfa' },
  { id: 'solar', light: { bg: '#fff7ea', panel: '#ffffff', accent: '#b45309', accent2: '#c2410c' }, label: 'Solar', bg: '#120c03', panel: '#1a1206', accent: '#ffb020', accent2: '#ff8a3d' },
  { id: 'ocean', light: { bg: '#eef8fb', panel: '#ffffff', accent: '#0369a1', accent2: '#0f766e' }, label: 'Ocean', bg: '#03141a', panel: '#06202a', accent: '#35d3ff', accent2: '#5eead4' },
  { id: 'dusk', light: { bg: '#fdf0f9', panel: '#ffffff', accent: '#be1c8c', accent2: '#b4530a' }, label: 'Dusk', bg: '#12060f', panel: '#1c0a18', accent: '#ff6bd6', accent2: '#ffb86b' },
  { id: 'graphite', light: { bg: '#f4f4f6', panel: '#ffffff', accent: '#8a6700', accent2: '#255fa6' }, label: 'Graphite', bg: '#0b0b0d', panel: '#141418', accent: '#f5c518', accent2: '#9ad1ff' },
] as const;

export type ThemeId = (typeof THEMES)[number]['id'];
export const THEME_KEY = 'solaris-theme';
export const THEME_EVENT = 'solaris-theme';
export const DEFAULT_THEME: ThemeId = 'forest';

/** User preference; 'system' follows the OS (prefers-color-scheme) live. */
export type ModePref = 'light' | 'dark' | 'system';
export const MODE_KEY = 'solaris-mode';
export const DEFAULT_MODE: ModePref = 'system';
export function isModePref(v: unknown): v is ModePref {
  return v === 'light' || v === 'dark' || v === 'system';
}

export function isThemeId(v: unknown): v is ThemeId {
  return THEMES.some((t) => t.id === v);
}

type Resolved = { fg: string; accent: string; accent2: string; accentHex: string; accent2Hex: string; muted: string };
let cache: Resolved | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener(THEME_EVENT, () => {
    cache = null;
  });
}

/** Resolved colours for canvas drawing (cached; refreshed when the theme changes). `accent` is "r,g,b". */
export function themeColors(): Resolved {
  if (typeof document === 'undefined') {
    return { fg: '233,243,228', accent: '200,245,66', accent2: '94,234,212', accentHex: '#c8f542', accent2Hex: '#5eead4', muted: '#8fa597' };
  }
  if (cache === null) {
    const cs = getComputedStyle(document.documentElement);
    const rgb = (n: string): string => cs.getPropertyValue(n).trim().split(/\s+/).join(',') || '200,245,66';
    cache = {
      fg: rgb('--fg-rgb'),
      accent: rgb('--accent-rgb'),
      accent2: rgb('--accent2-rgb'),
      accentHex: cs.getPropertyValue('--c-accent').trim() || '#c8f542',
      accent2Hex: cs.getPropertyValue('--c-accent2').trim() || '#5eead4',
      muted: cs.getPropertyValue('--c-muted').trim() || '#8fa597',
    };
  }
  return cache;
}
