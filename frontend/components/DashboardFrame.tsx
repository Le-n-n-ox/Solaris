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
  Zap,
} from 'lucide-react';
import { LANG_LABEL } from '@/lib/sim/narration';
import { useSolarisContext } from '@/components/SolarisProvider';
import AskSolaris from '@/components/AskSolaris';
import { ScenarioBar } from '@/components/panels/ScenarioBar';

const NAV_ITEMS = [
  { href: '/', label: 'Overview', icon: Sun },
  { href: '/energy', label: 'Energy', icon: Zap },
  { href: '/community', label: 'Community', icon: House },
  { href: '/insights', label: 'Insights', icon: ChartNoAxesCombined },
] as const;

const PAGE_COPY: Record<string, { title: string; description: string }> = {
  '/': { title: 'Grid overview', description: 'A live view of the village microgrid and its current operating state.' },
  '/energy': { title: 'Energy', description: 'Track solar generation, battery state and demand across the day.' },
  '/community': { title: 'Community', description: 'See how available power is shared across essential community services.' },
  '/insights': { title: 'Insights', description: 'Explore forecasts, decisions and the Solaris-versus-baseline comparison.' },
};

function fmtClock(timeHrs: number): string {
  const h = Math.floor(timeHrs) % 24;
  const m = Math.floor((timeHrs % 1) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function Kbd({ children }: { children: string }) {
  return (
    <kbd className="hidden rounded border border-white/15 bg-white/5 px-1 text-[10px] text-[#aab6c2] md:inline">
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
  const sRef = useRef(s);
  const uiRef = useRef({ showAsk, presentation });
  sRef.current = s;
  uiRef.current = { showAsk, presentation };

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
          router.push('/insights#baseline');
          break;
        case 'a':
        case 'A':
          setShowAsk((value) => !value);
          break;
        case 'l':
        case 'L':
          current.cycleLang();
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
          if (uiRef.current.showAsk) setShowAsk(false);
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

  const page = PAGE_COPY[pathname] ?? PAGE_COPY['/'];

  return (
    <div className="dashboard-shell min-h-screen">
      {!s.chromeHidden && !presentation && (
        <header className="dashboard-header sticky top-0 z-40 border-b border-white/[0.08]">
          <div className="mx-auto flex max-w-[1680px] flex-wrap items-center gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <Link href="/" className="flex shrink-0 items-center gap-2.5 rounded-xl focus-visible:outline">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f5b301]/15 text-[#f5b301]">
                <Sun size={21} aria-hidden />
              </span>
              <span>
                <span className="block font-display text-sm font-bold tracking-tight text-[#eef2f6] sm:text-base">Solaris Grid AI</span>
                <span className="block text-[10px] text-[#aab6c2]">SIMULATED MICROGRID</span>
              </span>
            </Link>

            <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
              <span className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium tabular-nums text-[#eef2f6]">
                {fmtClock(s.snap.timeHrs)}
              </span>
              <span className="rounded-lg border border-[#f5b301]/30 bg-[#f5b301]/10 px-2.5 py-1.5 text-[10px] font-bold tracking-wide text-[#f5b301]">
                SIM
              </span>
              <span className={`hidden items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium sm:flex ${
                s.backendMode === 'live'
                  ? 'border-[#3ddc84]/30 bg-[#3ddc84]/10 text-[#3ddc84]'
                  : 'border-white/10 bg-white/[0.04] text-[#aab6c2]'
              }`}>
                <span className={`live-dot h-1.5 w-1.5 rounded-full ${s.backendMode === 'live' ? 'bg-[#3ddc84]' : 'bg-[#aab6c2]'}`} />
                {s.backendMode === 'live' ? 'Backend connected' : 'Offline simulation'}
              </span>
            </div>

            <nav aria-label="Main navigation" className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto pt-1 md:order-2 md:mx-2 md:w-auto md:flex-1 md:justify-center md:pt-0">
              {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
                const active = pathname === href;
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors sm:px-4 ${
                      active
                        ? 'bg-white/10 text-white shadow-[inset_0_-2px_0_#f5b301]'
                        : 'text-[#aab6c2] hover:bg-white/[0.05] hover:text-white'
                    }`}
                  >
                    <Icon size={15} aria-hidden />
                    {label}
                  </Link>
                );
              })}
            </nav>

            <div className="order-2 flex items-center gap-1.5 md:order-3">
              <button
                type="button"
                onClick={() => s.triggerScenario('lowbattery')}
                title="Run low-battery drill"
                aria-label="Run low-battery drill"
                className="rounded-lg border border-white/10 bg-white/[0.04] p-2 text-[#aab6c2] transition-colors hover:border-[#ff5d5d]/50 hover:text-[#ff5d5d]"
              >
                <BatteryWarning size={16} aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => setShowAsk(true)}
                title="Ask Solaris (A)"
                className="flex items-center gap-2 rounded-lg border border-[#35d3ff]/25 bg-[#35d3ff]/[0.08] px-3 py-2 text-xs font-semibold text-[#35d3ff] transition-colors hover:bg-[#35d3ff]/15"
              >
                <MessageCircleQuestion size={15} aria-hidden />
                <span className="hidden sm:inline">Ask Solaris</span>
                <Kbd>A</Kbd>
              </button>
              <button
                type="button"
                onClick={() => setPresentation(true)}
                title="Presentation mode (P)"
                aria-label="Enter presentation mode"
                className="rounded-lg border border-white/10 bg-white/[0.04] p-2 text-[#aab6c2] transition-colors hover:bg-white/10 hover:text-white"
              >
                <Presentation size={16} aria-hidden />
              </button>
            </div>
          </div>
          <div className="mx-auto flex max-w-[1680px] items-center gap-2 px-4 pb-3 sm:px-6 lg:px-8">
            <Activity size={13} className="text-[#3ddc84]" aria-hidden />
            <h1 className="font-display text-xs font-semibold text-[#eef2f6]">{page.title}</h1>
            <span className="hidden text-xs text-[#82909f] sm:inline">{page.description}</span>
            <span className="ml-auto flex items-center gap-1 text-[10px] text-[#82909f]">
              {LANG_LABEL[s.lang]}
              <button type="button" onClick={s.cycleLang} className="rounded px-1.5 py-0.5 text-[#aab6c2] hover:bg-white/10" title="Change narration language (L)">Change</button>
            </span>
          </div>
        </header>
      )}

      <main className={`mx-auto max-w-[1680px] px-4 pt-5 sm:px-6 sm:pt-7 lg:px-8 ${s.chromeHidden || presentation ? 'pb-10' : 'pb-[390px] lg:pb-[300px]'}`}>
        <div key={pathname} className="dashboard-page">
          {children}
        </div>
      </main>

      {!s.chromeHidden && !presentation && (
        <div className="dashboard-dock fixed inset-x-0 bottom-0 z-30 px-3 pt-8 pb-3 sm:px-5 sm:pb-4">
          <div className="mx-auto max-w-[1080px] space-y-2">
            <div className="rounded-lg border border-white/[0.08] bg-[#0b1118]/90 px-3 py-1.5 text-center text-xs text-[#c8d0d8] shadow-lg backdrop-blur-xl">
              {s.caption}
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#0b1118]/90 px-3 pt-2 pb-1 shadow-lg backdrop-blur-xl">
              <div className="mb-1 flex items-center gap-3">
                <span className="w-16 shrink-0 text-[10px] text-[#aab6c2] tabular-nums">{fmtClock(s.snap.timeHrs)} sim</span>
                <input
                  type="range"
                  min={0}
                  max={24}
                  step={0.25}
                  value={Math.min(24, Math.max(0, s.snap.timeHrs))}
                  onChange={(e) => s.scrubTo(Number(e.target.value))}
                  aria-label="24-hour simulation timeline"
                  className="w-full accent-[#f5b301]"
                />
                <span className="shrink-0 text-[10px] text-[#aab6c2]">{s.paused ? 'Paused' : 'Live'}</span>
              </div>
              <div className="flex justify-between pl-[76px] pr-12 text-[9px] text-[#82909f]" aria-hidden>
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
            <p className="hidden text-center text-[10px] text-[#82909f] sm:block">Illustrative simulation outputs, not field measurements</p>
          </div>
        </div>
      )}

      {presentation && (
        <button
          type="button"
          onClick={() => setPresentation(false)}
          className="fixed top-4 right-4 z-50 rounded-xl border border-white/15 bg-[#0b1118]/90 px-4 py-2 text-xs font-semibold text-white shadow-lg backdrop-blur-xl"
        >
          Exit presentation <Kbd>P</Kbd>
        </button>
      )}

      {s.chromeHidden && (
        <div className="fixed inset-x-0 bottom-8 z-40 mx-auto w-fit max-w-[85%] rounded-xl border border-white/10 bg-[#0b1118]/90 px-5 py-2.5 text-center text-sm text-white shadow-lg backdrop-blur-xl">
          {s.caption}
        </div>
      )}

      <AskSolaris open={showAsk} onClose={() => setShowAsk(false)} messages={s.messages} asking={s.asking} onSend={s.sendChat} />
    </div>
  );
}
