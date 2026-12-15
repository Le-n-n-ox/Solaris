'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  DEFAULT_MODE,
  DEFAULT_THEME,
  isModePref,
  isThemeId,
  MODE_KEY,
  THEME_EVENT,
  THEME_KEY,
  type ModePref,
  type ThemeId,
} from '@/lib/themes';

type ThemeCtx = {
  theme: ThemeId;
  setTheme: (t: ThemeId) => void;
  /** The saved preference: light, dark or system. */
  mode: ModePref;
  setMode: (m: ModePref) => void;
  /** What is actually applied right now (system resolved against the OS). */
  resolved: 'light' | 'dark';
};
const Ctx = createContext<ThemeCtx>({
  theme: DEFAULT_THEME,
  setTheme: () => undefined,
  mode: DEFAULT_MODE,
  setMode: () => undefined,
  resolved: 'dark',
});

/** Inline script (runs before first paint) so the saved theme and mode never flash the defaults. */
export const THEME_INIT_SCRIPT = `try{var d=document.documentElement,t=localStorage.getItem('${THEME_KEY}'),m=localStorage.getItem('${MODE_KEY}')||'${DEFAULT_MODE}';if(t)d.setAttribute('data-theme',t);d.setAttribute('data-mode',m==='system'?(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'):m)}catch(e){}`;

const systemMode = (): 'light' | 'dark' => (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeId>(DEFAULT_THEME);
  const [mode, setModeState] = useState<ModePref>(DEFAULT_MODE);
  const [resolved, setResolved] = useState<'light' | 'dark'>('dark');

  const apply = useCallback((m: ModePref) => {
    const r = m === 'system' ? systemMode() : m;
    document.documentElement.setAttribute('data-mode', r);
    setResolved(r);
    window.dispatchEvent(new Event(THEME_EVENT)); // canvases re-read their colours
  }, []);

  useEffect(() => {
    const savedTheme = document.documentElement.getAttribute('data-theme');
    if (isThemeId(savedTheme)) setThemeState(savedTheme);
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(MODE_KEY);
    } catch {
      /* ignore */
    }
    const m = isModePref(saved) ? saved : DEFAULT_MODE;
    setModeState(m);
    setResolved(m === 'system' ? systemMode() : m);
  }, []);

  // While on "system", follow the OS setting live.
  useEffect(() => {
    if (mode !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = (): void => apply('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [mode, apply]);

  const setTheme = useCallback((t: ThemeId) => {
    setThemeState(t);
    document.documentElement.setAttribute('data-theme', t);
    try {
      localStorage.setItem(THEME_KEY, t);
    } catch {
      /* private mode: theme still applies for this session */
    }
    window.dispatchEvent(new Event(THEME_EVENT));
  }, []);

  const setMode = useCallback(
    (m: ModePref) => {
      setModeState(m);
      try {
        localStorage.setItem(MODE_KEY, m);
      } catch {
        /* ignore */
      }
      apply(m);
    },
    [apply],
  );

  const value = useMemo(() => ({ theme, setTheme, mode, setMode, resolved }), [theme, setTheme, mode, setMode, resolved]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme(): ThemeCtx {
  return useContext(Ctx);
}
