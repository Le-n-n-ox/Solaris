'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  BatteryWarning,
  ChartNoAxesCombined,
  House,
  MessageCircleQuestion,
  Presentation,
  Sun,
  Wallet,
  Zap,
} from 'lucide-react';
import { LANG_LABEL } from '@/lib/sim/narration';
import { useSolarisContext } from '@/components/SolarisProvider';
import AskSolaris from '@/components/AskSolaris';
import { ScenarioBar } from '@/components/panels/ScenarioBar';
import { SiteMenu } from '@/components/SiteMenu';
import { PaymentsDialog } from '@/components/payments/PaymentsDialog';

const NAV_ITEMS = [
  { href: '/simulation', label: 'Overview', icon: Sun },
  { href: '/simulation/energy', label: 'Energy', icon: Zap },
  { href: '/simulation/community', label: 'Community', icon: House },
  { href: '/simulation/insights', label: 'Insights', icon: ChartNoAxesCombined },
] as const;

const PAGE_COPY: Record<string, { title: string; description: string }> = {
  '/simulation': { title: 'Grid overview', description: 'A live view of the village microgrid and its current operating state.' },
  '/simulation/energy': { title: 'Energy', description: 'Track solar generation, battery state and demand across the day.' },
  '/simulation/community': { title: 'Community', description: 'See how available power is shared across essential community services.' },
  '/simulation/insights': { title: 'Insights', description: 'Explore forecasts, decisions and the Solaris-versus-baseline comparison.' },
};

function fmtClock(timeHrs: number): string {
  const h = Math.floor(timeHrs) % 24;
  const m = Math.floor((timeHrs % 1) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function Kbd({ children }: { children: string }) {
  return (
    <kbd className="hidden rounded border border-[rgb(var(--fg-rgb)/0.15)] bg-[rgb(var(--fg-rgb)/0.05)] px-1 text-[10px] text-[var(--c-muted)] md:inline">
      {children}
    </kbd>
  );
}

export function DashboardFrame({ children }: { children: ReactNode }) {
  const s = useSolarisContext();
  const pathname = usePathname();
  const router = useRouter();
  const [showAsk, setShowAsk] = useState(false);
  const [presentation, setPresentation] = useState(false);
  const [showPay, setShowPay] = useState(false);
  const sRef = useRef(s);
  const headerRef = useRef<HTMLElement | null>(null);
  /* Auto-hiding dock (mouse/trackpad screens): controls slide up when the pointer nears the bottom. */
  const [canHover, setCanHover] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);
  const overDock = useRef(false);
  const dockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const uiRef = useRef({ showAsk, presentation, showPay });
  sRef.current = s;
  uiRef.current = { showAsk, presentation, showPay };

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null;
      if (target !== null) {
        if (target.tagName === 'TEXTAREA' || target.isContentEditable) return;
        if (target.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button', 'submit'].includes((target as HTMLInputElement).type)) return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const current = sRef.current;
      switch (e.key) {
        case '1':
          current.triggerScenario('cloud');
          break;
        case '2':
          current.triggerScenario('spike');
          break;
        case '3':
          current.triggerScenario('ev');
          break;
        case '4':
          current.triggerScenario('lowbattery');
          break;
        case 'b':
        case 'B':
          router.push('/simulation/insights#baseline');
          break;
        case 'a':
        case 'A':
          setShowAsk((value) => !value);
          break;
        case 'l':
        case 'L':
          current.cycleLang();
          break;
        case 'c':
        case 'C':
          setShowPay((value) => !value);
          break;
        case 'p':
        case 'P':
          setPresentation((value) => !value);
          break;
        case ' ':
          e.preventDefault();
          current.togglePause();
          break;
        case 'Escape':
          if (uiRef.current.showPay) setShowPay(false);
          else if (uiRef.current.showAsk) setShowAsk(false);
          else if (uiRef.current.presentation) setPresentation(false);
          else if (current.focusKey !== null) current.focusOn(null);
          break;
        default:
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [router]);

  // Publish the header height as --hdr-h so full-bleed pages (the 3D overview) sit right under it.
  useEffect(() => {
    const root = document.documentElement;
    const el = headerRef.current;
    if (el === null || presentation || s.chromeHidden) {
      root.style.setProperty('--hdr-h', '0px');
      return;
    }
    const ro = new ResizeObserver(() => root.style.setProperty('--hdr-h', `${Math.round(el.getBoundingClientRect().height)}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, [presentation, s.chromeHidden]);

  useEffect(() => {
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const apply = (): void => {
      setCanHover(mq.matches);
      if (!mq.matches) setDockOpen(true);
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  useEffect(() => {
    if (!canHover) return;
    setDockOpen(false);
    const onMove = (e: MouseEvent): void => {
      const near = e.clientY > window.innerHeight - 140;
      if (near || overDock.current) {
        if (dockTimer.current !== null) clearTimeout(dockTimer.current);
        dockTimer.current = null;
        setDockOpen(true);
      } else if (dockTimer.current === null) {
        dockTimer.current = setTimeout(() => {
          dockTimer.current = null;
          if (!overDock.current) setDockOpen(false);
        }, 700);
      }
    };
    window.addEventListener('mousemove', onMove);
    return () => {
      window.removeEventListener('mousemove', onMove);
      if (dockTimer.current !== null) clearTimeout(dockTimer.current);
    };
  }, [canHover]);

  const page = PAGE_COPY[pathname] ?? PAGE_COPY['/simulation'];

  return (
    <div className="dashboard-shell min-h-screen">
      {!s.chromeHidden && !presentation && (
        <header ref={headerRef} className="dashboard-header sticky top-0 z-40 border-b border-[rgb(var(--fg-rgb)/0.08)]">
          <div className="mx-auto flex max-w-[1680px] flex-wrap items-center gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <Link href="/" title="Back to project overview" className="flex shrink-0 items-center gap-2.5 rounded-xl focus-visible:outline">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--c-accent)]/15 text-[var(--c-accent)]">
                <Sun size={21} aria-hidden />
              </span>
              <span>
                <span className="block font-display text-sm font-bold tracking-tight text-[var(--c-text)] sm:text-base">Solaris Grid AI</span>
                <span className="block text-[10px] text-[var(--c-muted)]">SIMULATED MICROGRID</span>
              </span>
            </Link>

            <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
              <span className="rounded-lg border border-[rgb(var(--fg-rgb)/0.1)] bg-[rgb(var(--fg-rgb)/0.04)] px-2.5 py-1.5 text-xs font-medium tabular-nums text-[var(--c-text)]">
                {fmtClock(s.snap.timeHrs)}
              </span>
              <span className="rounded-lg border border-[var(--c-accent)]/30 bg-[var(--c-accent)]/10 px-2.5 py-1.5 text-[10px] font-bold tracking-wide text-[var(--c-accent)]">
                SIM
              </span>
              <span className={`hidden items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium sm:flex ${
                s.backendMode === 'live'
                  ? 'border-[#3ddc84]/30 bg-[#3ddc84]/10 text-[#3ddc84]'
                  : 'border-[rgb(var(--fg-rgb)/0.1)] bg-[rgb(var(--fg-rgb)/0.04)] text-[var(--c-muted)]'
              }`}>
                <span className={`live-dot h-1.5 w-1.5 rounded-full ${s.backendMode === 'live' ? 'bg-[#3ddc84]' : 'bg-[var(--c-muted)]'}`} />
                {s.backendMode === 'live' ? 'Backend connected' : 'Offline simulation'}
              </span>
            </div>

            <nav aria-label="Main navigation" className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden xl:order-2 xl:mx-2 xl:w-auto xl:flex-1 xl:justify-center xl:pt-0">
              {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
                const active = pathname === href;
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors sm:px-4 ${
                      active
                        ? 'bg-[rgb(var(--fg-rgb)/0.1)] text-[var(--c-text)] shadow-[inset_0_-2px_0_var(--c-accent)]'
                        : 'text-[var(--c-muted)] hover:bg-[rgb(var(--fg-rgb)/0.05)] hover:text-[var(--c-text)]'
                    }`}
                  >
                    <Icon size={15} aria-hidden />
                    {label}
                  </Link>
                );
              })}
            </nav>

            <div className="order-2 flex items-center gap-1.5 xl:order-3">
              <button
                type="button"
                onClick={() => s.triggerScenario('lowbattery')}
                title="Run low-battery drill"
                aria-label="Run low-battery drill"
                className="rounded-lg border border-[rgb(var(--fg-rgb)/0.1)] bg-[rgb(var(--fg-rgb)/0.04)] p-2 text-[var(--c-muted)] transition-colors hover:border-[#ff5d5d]/50 hover:text-[#ff5d5d]"
              >
                <BatteryWarning size={16} aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => setShowAsk(true)}
                title="Ask Solaris (A)"
                className="flex items-center gap-2 rounded-lg border border-[#35d3ff]/25 bg-[#35d3ff]/[0.08] px-3 py-2 text-xs font-semibold text-[color-mix(in_srgb,#35d3ff_50%,var(--c-text))] transition-colors hover:bg-[#35d3ff]/15"
              >
                <MessageCircleQuestion size={15} aria-hidden />
                <span className="hidden sm:inline">Ask Solaris</span>
                <Kbd>A</Kbd>
              </button>
              <button
                type="button"
                onClick={() => setShowPay(true)}
                title="Pay for an e-boda charge (C)"
                className="flex items-center gap-2 rounded-lg border border-[var(--c-accent2)]/25 bg-[var(--c-accent2)]/[0.08] px-3 py-2 text-xs font-semibold text-[var(--c-accent2)] transition-colors hover:bg-[var(--c-accent2)]/15"
              >
                <Wallet size={15} aria-hidden />
                <span className="hidden sm:inline">Pay &amp; charge</span>
              </button>
              <button
                type="button"
                onClick={() => setPresentation(true)}
                title="Presentation mode (P)"
                aria-label="Enter presentation mode"
                className="rounded-lg border border-[rgb(var(--fg-rgb)/0.1)] bg-[rgb(var(--fg-rgb)/0.04)] p-2 text-[var(--c-muted)] transition-colors hover:bg-[rgb(var(--fg-rgb)/0.1)] hover:text-[var(--c-text)]"
              >
                <Presentation size={16} aria-hidden />
              </button>
              <SiteMenu />
            </div>
          </div>
          <div className="mx-auto flex max-w-[1680px] items-center gap-2 px-4 pb-3 sm:px-6 lg:px-8">
            <Activity size={13} className="text-[#3ddc84]" aria-hidden />
            <h1 className="font-display text-xs font-semibold text-[var(--c-text)]">{page.title}</h1>
            <span className="hidden text-xs text-[var(--c-muted)] sm:inline">{page.description}</span>
            <span className="ml-auto flex items-center gap-1 text-[10px] text-[var(--c-muted)]">
              {LANG_LABEL[s.lang]}
              <button type="button" onClick={s.cycleLang} className="rounded px-1.5 py-0.5 text-[var(--c-muted)] hover:bg-[rgb(var(--fg-rgb)/0.1)]" title="Change narration language (L)">Change</button>
            </span>
          </div>
        </header>
      )}

      <main className={`mx-auto max-w-[1680px] px-4 pt-5 sm:px-6 sm:pt-7 lg:px-8 ${s.chromeHidden || presentation ? 'pb-10' : canHover ? 'pb-28' : 'pb-[390px] lg:pb-[300px]'}`}>
        <div key={pathname} className="dashboard-page">
          {children}
        </div>
      </main>

      {!s.chromeHidden && !presentation && (
        <div
          className={`dashboard-dock fixed inset-x-0 bottom-0 z-30 px-3 pb-3 sm:px-5 sm:pb-4 ${dockOpen ? 'pt-8' : 'dock-closed pt-2'}`}
          onMouseEnter={() => {
            overDock.current = true;
            setDockOpen(true);
          }}
          onMouseLeave={() => {
            overDock.current = false;
          }}
        >
          <div className="mx-auto max-w-[1080px] space-y-2">
            <div className="rounded-lg border border-[rgb(var(--fg-rgb)/0.08)] bg-[var(--c-panel)]/95 px-3 py-1.5 text-center text-xs text-[var(--c-text)] shadow-lg">
              {s.caption}
              {!dockOpen && (
                <button
                  type="button"
                  onClick={() => setDockOpen(true)}
                  className="ml-3 rounded-md border border-[rgb(var(--fg-rgb)/0.12)] px-2 py-0.5 text-[10px] text-[var(--c-muted)] hover:text-[var(--c-text)]"
                >
                  ▲ Controls
                </button>
              )}
            </div>
            <div className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${dockOpen ? 'grid-rows-[1fr] opacity-100' : 'pointer-events-none grid-rows-[0fr] opacity-0'}`}>
            <div className="min-h-0 space-y-2 overflow-hidden">
            <div className="rounded-xl border border-[rgb(var(--fg-rgb)/0.08)] bg-[var(--c-panel)]/95 px-3 pt-2 pb-1 shadow-lg">
              <div className="mb-1 flex items-center gap-3">
                <span className="w-16 shrink-0 text-[10px] text-[var(--c-muted)] tabular-nums">{fmtClock(s.snap.timeHrs)} sim</span>
                <input
                  type="range"
                  min={0}
                  max={24}
                  step={0.25}
                  value={Math.min(24, Math.max(0, s.snap.timeHrs))}
                  onChange={(e) => s.scrubTo(Number(e.target.value))}
                  aria-label="24-hour simulation timeline"
                  className="w-full accent-[var(--c-accent)]"
                />
                <span className="shrink-0 text-[10px] text-[var(--c-muted)]">{s.paused ? 'Paused' : 'Live'}</span>
              </div>
              <div className="flex justify-between pl-[76px] pr-12 text-[9px] text-[var(--c-muted)]" aria-hidden>
                <span>00</span><span>06</span><span>12</span><span>18</span><span>24</span>
              </div>
            </div>
            <ScenarioBar
              onScenario={(key) => s.triggerScenario(key)}
              onDemo={s.toggleTour}
              onRecord={s.startRecording}
              recording={s.recording}
              autoRotate={s.autoRotate}
              onAutoRotate={s.setAutoRotate}
              speed={s.speed}
              onSpeed={s.cycleSpeed}
              voice={s.voice}
              onVoice={s.setVoice}
              lang={s.lang}
              onLang={s.cycleLang}
              paused={s.paused}
              onPause={s.togglePause}
            />
            <p className="hidden text-center text-[10px] text-[var(--c-muted)] sm:block">Illustrative simulation outputs, not field measurements</p>
            </div>
            </div>
          </div>
        </div>
      )}

      {presentation && (
        <button
          type="button"
          onClick={() => setPresentation(false)}
          className="fixed top-4 right-4 z-50 rounded-xl border border-[rgb(var(--fg-rgb)/0.15)] bg-[var(--c-panel)]/95 px-4 py-2 text-xs font-semibold text-[var(--c-text)] shadow-lg"
        >
          Exit presentation <Kbd>P</Kbd>
        </button>
      )}

      {s.chromeHidden && (
        <div className="fixed inset-x-0 bottom-8 z-40 mx-auto w-fit max-w-[85%] rounded-xl border border-[rgb(var(--fg-rgb)/0.1)] bg-[var(--c-panel)]/95 px-5 py-2.5 text-center text-sm text-[var(--c-text)] shadow-lg">
          {s.caption}
        </div>
      )}

      <PaymentsDialog open={showPay} onClose={() => setShowPay(false)} onLocalSimulate={() => s.triggerScenario('ev')} />

      <AskSolaris open={showAsk} onClose={() => setShowAsk(false)} messages={s.messages} asking={s.asking} onSend={s.sendChat} />
    </div>
  );
}
