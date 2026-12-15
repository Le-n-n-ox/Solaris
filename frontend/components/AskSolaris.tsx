"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Send, Sparkles, X } from "lucide-react";
import type { ChatMessage } from "@/lib/ai";

interface AskSolarisProps {
  open: boolean;
  onClose: () => void;
  messages: ChatMessage[];
  asking: boolean;
  onSend: (q: string) => void;
}

const SUGGESTIONS = [
  "Why did the EV stop charging?",
  "How much solar did we save today?",
  "What happens if a cloud passes now?",
];

export default function AskSolaris({ open, onClose, messages, asking, onSend }: AskSolarisProps): React.JSX.Element | null {
  const [draft, setDraft] = useState("");
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, asking, open]);

  if (!open) return null;

  const send = (): void => {
    if (draft.trim().length === 0 || asking) return;
    onSend(draft);
    setDraft("");
  };

  return (
    <div className="pointer-events-auto fixed inset-y-0 right-0 z-50 flex w-[380px] max-w-[92vw] flex-col border-l border-[rgb(var(--fg-rgb)/0.1)] bg-[var(--c-panel)]/95 backdrop-blur-xl">
      <div className="flex items-center justify-between border-b border-[rgb(var(--fg-rgb)/0.1)] px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles size={16} className="text-[#35d3ff]" />
          <h2 className="font-display text-sm font-semibold tracking-wide">Ask Solaris</h2>
          <span className="rounded bg-[rgb(var(--fg-rgb)/0.1)] px-1.5 py-0.5 text-[10px] text-[var(--c-muted)]">sim</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Ask Solaris"
          className="rounded-lg p-1.5 text-[var(--c-muted)] transition-colors hover:bg-[rgb(var(--fg-rgb)/0.1)] hover:text-[var(--c-text)]"
        >
          <X size={16} />
        </button>
      </div>

      <div className="slim-scroll flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {messages.length === 0 && (
          <div className="space-y-2">
            <p className="text-xs leading-relaxed text-[var(--c-muted)]">
              Ask about the live simulation — decisions, charging, solar use. Answers are grounded in the
              current simulated state.
            </p>
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onSend(s)}
                className="block w-full rounded-lg border border-[rgb(var(--fg-rgb)/0.1)] bg-[rgb(var(--fg-rgb)/0.05)] px-3 py-2 text-left text-xs text-[var(--c-text)] transition-colors hover:border-[#35d3ff]/50 hover:bg-[#35d3ff]/10"
              >
                {s}
              </button>
            ))}
          </div>
        )}
        {messages.map((m, i) => (
          <div
            key={i}
            className={`max-w-[90%] rounded-xl px-3 py-2 text-xs leading-relaxed ${
              m.role === "user"
                ? "ml-auto bg-[#f5b301]/15 text-[var(--c-text)]"
                : "border border-[rgb(var(--fg-rgb)/0.1)] bg-[rgb(var(--fg-rgb)/0.05)] text-[var(--c-text)]"
            }`}
          >
            {m.content}
          </div>
        ))}
        {asking && (
          <div className="flex items-center gap-2 text-xs text-[var(--c-muted)]">
            <Loader2 size={14} className="animate-spin" /> Thinking…
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-[rgb(var(--fg-rgb)/0.1)] p-3">
        <div className="flex items-center gap-2">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") send();
            }}
            placeholder="Ask about the grid…"
            aria-label="Ask Solaris a question"
            className="font-body min-w-0 flex-1 rounded-lg border border-[rgb(var(--fg-rgb)/0.1)] bg-[rgb(var(--fg-rgb)/0.05)] px-3 py-2 text-xs text-[var(--c-text)] placeholder:text-[var(--c-muted)] focus:border-[#35d3ff]/60 focus:outline-none"
          />
          <button
            type="button"
            onClick={send}
            disabled={asking || draft.trim().length === 0}
            aria-label="Send question"
            className="rounded-lg bg-[#35d3ff]/20 p-2 text-[#35d3ff] transition-colors hover:bg-[#35d3ff]/30 disabled:opacity-40"
          >
            <Send size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}
