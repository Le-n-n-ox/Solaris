'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { BarChart3, Bike, Check, Home, House, Menu, Palette, Sun, X, Zap } from 'lucide-react';
import { useTheme } from '@/components/ThemeProvider';
import { THEMES } from '@/lib/themes';

const PAGES = [
  { href: '/', label: 'Home', hint: 'Project overview', icon: Home },
  { href: '/simulation', label: 'Overview', hint: 'Live 3D village', icon: Sun },
  { href: '/simulation/energy', label: 'Energy', hint: 'Power flow & gauges', icon: Zap },
  { href: '/simulation/community', label: 'Community', hint: 'Who gets power', icon: House },
  { href: '/simulation/insights', label: 'Insights', hint: 'Forecast & baseline', icon: BarChart3 },
  { href: '/rider', label: 'Rider', hint: 'Phone view: pay & charge', icon: Bike },
] as const;

/** Slide-in navigation drawer + theme picker. Shown at every screen size (the "mobile nav" everywhere). */
export function SiteMenu() {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const pathname = usePathname();
  const { theme, setTheme } = useTheme();

  useEffect(() => setMounted(true), []);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open menu"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Menu & themes"
        className="btn-ghost flex h-9 w-9 shrink-0 items-center justify-center"
      >
        <Menu size={17} aria-hidden />
      </button>
      {mounted &&
        open &&
        createPortal(
          <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label="Site menu">
            <div className="menu-backdrop absolute inset-0 bg-[rgb(var(--bg-rgb)/0.7)] backdrop-blur-sm" onClick={() => setOpen(false)} />
            <aside className="menu-drawer pay-card absolute top-0 right-0 flex h-full w-[min(360px,88vw)] flex-col overflow-y-auto rounded-none border-t-0 border-r-0 border-b-0 p-5">
              <div className="mb-5 flex items-center justify-between">
                <span className="title-caps text-base">
                  Solaris <span className="text-[var(--c-accent)]">Grid AI</span>
                </span>
                <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="btn-ghost p-2">
                  <X size={17} aria-hidden />
                </button>
              </div>

              <div className="eyebrow-lime mb-2">Pages</div>
              <nav aria-label="Site pages" className="mb-6 flex flex-col gap-1">
                {PAGES.map(({ href, label, hint, icon: Icon }, i) => {
                  const active = pathname === href;
                  return (
                    <Link
                      key={href}
                      href={href}
                      aria-current={active ? 'page' : undefined}
                      style={{ animationDelay: `${i * 45 + 80}ms` }}
                      className={`menu-item flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
                        active
                          ? 'border-[var(--c-accent)] bg-[var(--c-accent)]/10'
                          : 'border-transparent hover:border-[rgb(var(--accent-rgb)/0.3)] hover:bg-white/[0.04]'
                      }`}
                    >
                      <Icon size={17} className="text-[var(--c-accent)]" aria-hidden />
                      <span className="flex flex-col leading-tight">
                        <span className="text-sm font-semibold text-[var(--c-text)]">{label}</span>
                        <span className="text-[11px] text-[var(--c-muted)]">{hint}</span>
                      </span>
                    </Link>
                  );
                })}
              </nav>

              <div className="eyebrow-lime mb-2 flex items-center gap-1.5">
                <Palette size={12} aria-hidden /> Theme
              </div>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Colour theme">
                {THEMES.map((t) => {
                  const on = t.id === theme;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setTheme(t.id)}
                      className="pkg flex items-center gap-2.5 p-2.5 text-left"
                    >
                      <span
                        className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-white/15"
                        style={{ background: `linear-gradient(135deg, ${t.bg} 0 50%, ${t.panel} 50% 100%)` }}
                        aria-hidden
                      >
                        <span className="absolute right-1 bottom-1 h-3 w-3 rounded-full" style={{ background: t.accent }} />
                        <span className="absolute top-1 left-1 h-2 w-2 rounded-full" style={{ background: t.accent2 }} />
                      </span>
                      <span className="flex-1 text-xs font-semibold text-[var(--c-text)]">{t.label}</span>
                      {on && <Check size={14} className="pop-check text-[var(--c-accent)]" aria-hidden />}
                    </button>
                  );
                })}
              </div>
              <p className="mt-auto pt-6 text-[10px] leading-relaxed text-[var(--c-muted)]">
                Your theme is saved on this device. All figures are simulation outputs.
              </p>
            </aside>
          </div>,
          document.body,
        )}
    </>
  );
}
