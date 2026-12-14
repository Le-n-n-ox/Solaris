'use client';

import { ChevronRight, History, Sparkles } from 'lucide-react';
import { shortModelName } from '@/lib/ai';
import type { DecisionEntry } from './types';

type AiSummary = { headline: string; reason: string; model?: string | null };

type DecisionPanelProps = {
  latest: DecisionEntry | null;
  history: DecisionEntry[];
  ai: AiSummary | null;
};

function fmtClock(tHrs: number): string {
  const h = Math.floor(tHrs) % 24;
  const m = Math.floor((tHrs % 1) * 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function DecisionPanel({ latest, history, ai }: DecisionPanelProps) {
  return (
    <section
      className="rounded-2xl p-4 sm:p-5"
      style={{
        background: 'rgba(13,18,25,0.62)',
        border: '1px solid rgba(255,255,255,0.08)',
        backdropFilter: 'blur(12px)',
      }}
    >
      <div className="mb-4 flex items-center gap-2">
        <Sparkles size={18} color="#f5b301" aria-hidden />
        <h2 className="font-display text-base font-semibold text-[#eef2f6]">Decision</h2>
        <span className="font-body rounded border border-[rgba(255,255,255,0.12)] px-1.5 py-0.5 text-[10px] tracking-wider text-[#9aa7b4] uppercase">
          sim
        </span>
      </div>

      {latest === null ? (
        <p className="font-body rounded-xl py-6 text-center text-sm text-[#9aa7b4]">
          No decision yet — the optimizer has not run (simulation).
        </p>
      ) : (
        <div
          className="rounded-xl p-4"
          style={{
            background: 'linear-gradient(135deg, rgba(245,179,1,0.10), rgba(53,211,255,0.06))',
            border: '1px solid rgba(245,179,1,0.25)',
          }}
        >
          <div className="font-body text-[11px] font-semibold tracking-widest text-[#f5b301] uppercase">
            What the system decided
          </div>
          <div className="font-display mt-1 text-xl font-semibold text-[#eef2f6]">{latest.headline}</div>
          <div className="font-body mt-1 text-sm text-[#35d3ff]">{latest.action.replace(/-/g, " ")}</div>
          <div className="font-body mt-2 text-[11px] font-semibold tracking-widest text-[#9aa7b4] uppercase">
            Why
          </div>
          <div className="font-body mt-1 text-sm text-[#eef2f6]">{latest.reason}</div>
          <div className="font-body mt-2 text-[11px] text-[#9aa7b4] tabular-nums">
            decided at {fmtClock(latest.t)} · simulation
          </div>
        </div>
      )}

      {ai !== null && (
        <div
          className="mt-3 rounded-xl p-4"
          style={{ background: 'rgba(53,211,255,0.06)', border: '1px solid rgba(53,211,255,0.25)' }}
        >
          <div className="font-body flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-semibold tracking-widest text-[#35d3ff] uppercase">
            <Sparkles size={13} aria-hidden /> AI explanation
            {ai.model ? (
              <span className="ml-auto font-normal normal-case tracking-normal whitespace-nowrap text-[#9aa7b4]">
                AI · {shortModelName(ai.model)}
              </span>
            ) : null}
          </div>
          <div className="font-display mt-1 text-base font-semibold text-[#eef2f6]">{ai.headline}</div>
          <div className="font-body mt-1 text-sm text-[#eef2f6]">{ai.reason}</div>
          {latest !== null && (
            <div className="font-body mt-2 border-t border-[rgba(255,255,255,0.08)] pt-2 text-xs text-[#9aa7b4]">
              Rule reason: {latest.reason}
            </div>
          )}
        </div>
      )}

      <div className="font-body mt-4 mb-2 flex items-center gap-1.5 text-xs text-[#9aa7b4]">
        <History size={14} aria-hidden /> Timeline
      </div>
      {history.length === 0 ? (
        <p className="font-body text-xs text-[#9aa7b4]">No past decisions yet.</p>
      ) : (
        <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
          {history.map((d, i) => (
            <li
              key={`${d.t}-${i}`}
              className="flex items-center gap-2 rounded-lg px-3 py-2"
              style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}
            >
              <span className="font-body shrink-0 text-xs text-[#9aa7b4] tabular-nums">{fmtClock(d.t)}</span>
              <ChevronRight size={14} color="#9aa7b4" className="shrink-0" aria-hidden />
              <span className="font-body truncate text-sm text-[#eef2f6]" title={d.reason}>
                {d.headline}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
