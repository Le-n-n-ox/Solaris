/** AI client: FastAPI first, Next.js mirror fallback. Never throws to callers. */
import type { Lang } from "./sim/types";

export interface AiExplanation {
  headline: string;
  reason: string;
  action: string;
  impact: string;
  language: Lang;
  /** True when the text came from the rule-based fallback, not the model. */
  fallback: boolean;
  /** Full model id that answered, e.g. "nvidia/nemotron-3.5-super-vl-120b-a12b". Absent on fallback. */
  model?: string | null;
}

/** Short display label, e.g. "nvidia/nemotron-3.5-super-vl-120b-a12b" -> "nemotron-3.5-super". */
export function shortModelName(modelId: string): string {
  const name = modelId.split("/").pop() ?? modelId;
  const parts = name.split("-");
  return parts.length > 3 ? parts.slice(0, 3).join("-") : name;
}

export interface ExplainInput {
  timeHrs: number;
  solarW: number;
  soc: number;
  req: { clinic: number; homes: number; shops: number; ev: number };
  alloc: { clinic: number; homes: number; shops: number; ev: number; batteryCharge: number };
  headline: string;
  reason: string;
  action: string;
  language: Lang;
}

const FASTAPI = "http://localhost:8000";

async function postJson<T>(url: string, body: unknown, timeoutMs: number): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Explain the current decision. FastAPI first, Next.js route if it is down. */
export async function fetchExplanation(input: ExplainInput): Promise<AiExplanation | null> {
  try {
    const r = await postJson<{
      headline: string;
      reason: string;
      action: string;
      impact: string;
      language: string;
      fallback?: boolean;
      model?: string | null;
    }>(
      `${FASTAPI}/ai/explain`,
      {
        language: input.language,
        state: {
          sim_hour: input.timeHrs,
          solar_w: input.solarW,
          soc: input.soc,
          requested: input.req,
          allocation: {
            clinic: input.alloc.clinic,
            homes: input.alloc.homes,
            shops: input.alloc.shops,
            ev: input.alloc.ev,
            battery_charge: input.alloc.batteryCharge,
            headline: input.headline,
            reason: input.reason,
            action: input.action,
          },
        },
      },
      90000,
    );
    if (typeof r.headline !== "string" || typeof r.reason !== "string") return null;
    return {
      headline: r.headline,
      reason: r.reason,
      action: typeof r.action === "string" ? r.action : input.action,
      impact: typeof r.impact === "string" ? r.impact : "",
      language: input.language,
      fallback: r.fallback === true,
      model: typeof r.model === "string" ? r.model : null,
    };
  } catch {
    try {
      return await postJson<AiExplanation>("/api/ai/explain", input, 90000);
    } catch {
      return null;
    }
  }
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

const LANG_SUFFIX: Record<Lang, string> = {
  en: "",
  sw: " (Jibu kwa Kiswahili.)",
  luo: " (Dwol e Dholuo.)",
};

export async function askSolaris(
  question: string,
  context: Omit<ExplainInput, "language"> & { decisions: string[]; totals: Record<string, number> },
  history: ChatMessage[],
  language: Lang,
): Promise<string | null> {
  try {
    const r = await postJson<{ reply?: string; answer?: string }>(
      `${FASTAPI}/ai/chat`,
      {
        messages: [
          ...history.map((m) => ({ role: m.role, content: m.content })),
          { role: "user", content: question + LANG_SUFFIX[language] },
        ],
        context: {
          current: context,
          decisions: context.decisions,
        },
      },
      20000,
    );
    const text = r.reply ?? r.answer;
    return typeof text === "string" && text.length > 0 ? text : null;
  } catch {
    try {
      const r = await postJson<{ answer: string }>(
        "/api/ai/chat",
        { question, context, history, language },
        25000,
      );
      return typeof r.answer === "string" && r.answer.length > 0 ? r.answer : null;
    } catch {
      return null;
    }
  }
}

export async function backendAlive(): Promise<boolean> {
  try {
    const res = await fetch(`${FASTAPI}/health`, { signal: AbortSignal.timeout(2500) });
    return res.ok;
  } catch {
    return false;
  }
}
