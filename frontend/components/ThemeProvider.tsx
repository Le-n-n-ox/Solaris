'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { DEFAULT_THEME, isThemeId, THEME_EVENT, THEME_KEY, type ThemeId } from '@/lib/themes';

type ThemeCtx = { theme: ThemeId; setTheme: (t: ThemeId) => void };
const Ctx = createContext<ThemeCtx>({ theme: DEFAULT_THEME, setTheme: () => undefined });

/** Inline script (runs before first paint) so the saved theme never flashes the default. */
export const THEME_INIT_SCRIPT = `try{var t=localStorage.getItem('${THEME_KEY}');if(t)document.documentElement.setAttribute('data-theme',t)}catch(e){}`;

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeId>(DEFAULT_THEME);

  useEffect(() => {
    const saved = document.documentElement.getAttribute('data-theme');
    if (isThemeId(saved)) setThemeState(saved);
  }, []);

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

  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme(): ThemeCtx {
  return useContext(Ctx);
}
