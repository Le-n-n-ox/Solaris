/** POST /api/ai/chat — Next.js mirror of the "Ask Solaris" operator chat. */
import { NextResponse } from "next/server";
import { nvidiaChatWithModel } from "@/lib/server/nvidia";

interface ChatBody {
  question: string;
  context: {
    timeHrs: number;
    solarW: number;
    soc: number;
    req: { clinic: number; homes: number; shops: number; ev: number };
    alloc: { clinic: number; homes: number; shops: number; ev: number; batteryCharge: number };
    headline: string;
    reason: string;
    decisions: string[];
    totals: Record<string, number>;
  };
  history: { role: "user" | "assistant"; content: string }[];
  language: "en" | "sw" | "luo";
}

const LANG_NAME = { en: "English", sw: "Kiswahili", luo: "Dholuo" } as const;

const FALLBACK_ANSWER = {
  en: "The AI service is unreachable, so here is the rule-based summary (simulation): ",
  sw: "Huduma ya AI haipatikani, kwa hivyo huu ni muhtasari wa kisheria (simulation): ",
  luo: "AI ok nyal kony, kuom nyiso mar chik (simulation): ",
} as const;

export async function POST(req: Request): Promise<NextResponse> {
  let body: ChatBody;
  try {
    body = (await req.json()) as ChatBody;
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  if (!body?.question || !body.context) {
    return NextResponse.json({ error: "missing question or context" }, { status: 400 });
  }
  const lang = body.language && body.language in LANG_NAME ? body.language : "en";
  const c = body.context;
  const stateLine =
    `Time ${c.timeHrs.toFixed(2)}h (simulation). Solar ${Math.round(c.solarW)} W, battery ${c.soc.toFixed(0)}%. ` +
    `Served W — clinic ${c.alloc.clinic}/${c.req.clinic}, homes ${c.alloc.homes}/${c.req.homes}, shops ${c.alloc.shops}/${c.req.shops}, EV ${c.alloc.ev}/${c.req.ev}. ` +
    `Latest decision: ${c.headline} — ${c.reason}`;

  const history = (Array.isArray(body.history) ? body.history : [])
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-8)
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content.slice(0, 1000) }));

  const result = await nvidiaChatWithModel(
    [
      {
        role: "system",
        content: `You are "Ask Solaris", the operator assistant for Solaris Grid AI, a SIMULATED solar mini-grid for Kenyan communities (priorities: clinic 100 > homes 80 > shops 60 > EV 50 flexible; battery 20-95%; EV charging shifts into midday solar surplus and out of the evening peak). Answer in ${LANG_NAME[lang]}, briefly (under 120 words). Ground every answer in the live state below and the recent decisions. Always say figures are simulation outputs; never invent measured field results. Recent decisions: ${(c.decisions ?? []).slice(0, 6).join(" | ") || "none yet"}.`,
      },
      ...history,
      { role: "user" as const, content: `Live state: ${stateLine}\n\nOperator question: ${body.question.slice(0, 500)}` },
    ],
    { timeoutMs: 20000, maxTokens: 1500, temperature: 0.4 },
  );

  if (!result) {
    return NextResponse.json({ answer: FALLBACK_ANSWER[lang] + stateLine, fallback: true });
  }
  return NextResponse.json({ answer: result.content, fallback: false, model: result.model });
}
