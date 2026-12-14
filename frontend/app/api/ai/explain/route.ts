/** POST /api/ai/explain — Next.js mirror of the FastAPI AI explainer. */
import { NextResponse } from "next/server";
import { nvidiaChatWithModel } from "@/lib/server/nvidia";

interface ExplainBody {
  timeHrs: number;
  solarW: number;
  soc: number;
  req: { clinic: number; homes: number; shops: number; ev: number };
  alloc: { clinic: number; homes: number; shops: number; ev: number; batteryCharge: number };
  headline: string;
  reason: string;
  action: string;
  language: "en" | "sw" | "luo";
}

const LANG_NAME = { en: "English", sw: "Kiswahili", luo: "Dholuo" } as const;

function fallback(body: ExplainBody): object {
  return {
    headline: body.headline,
    reason: body.reason,
    action: body.action,
    impact: "Clinic stays powered; flexible loads absorb the change.",
    language: body.language,
    fallback: true,
  };
}

export async function POST(req: Request): Promise<NextResponse> {
  let body: ExplainBody;
  try {
    body = (await req.json()) as ExplainBody;
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  if (!body || typeof body.headline !== "string" || typeof body.reason !== "string") {
    return NextResponse.json({ error: "missing decision fields" }, { status: 400 });
  }
  const lang = body.language && body.language in LANG_NAME ? body.language : "en";

  const result = await nvidiaChatWithModel(
    [
      {
        role: "system",
        content: `You explain decisions of Solaris Grid AI, a simulated solar mini-grid controller (simulation outputs only — never claim measured field results). Reply ONLY with JSON: {"headline": string, "reason": string, "action": string, "impact": string}. Write in ${LANG_NAME[lang]}. Keep headline under 90 chars.`,
      },
      {
        role: "user",
        content: `Time ${body.timeHrs.toFixed(2)}h, solar ${Math.round(body.solarW)} W, battery ${body.soc.toFixed(0)}%. Requests W: clinic ${body.req.clinic}, homes ${body.req.homes}, shops ${body.req.shops}, EV ${body.req.ev}. Served W: clinic ${body.alloc.clinic}, homes ${body.alloc.homes}, shops ${body.alloc.shops}, EV ${body.alloc.ev}, battery charge ${body.alloc.batteryCharge}. Rule decision: ${body.headline} — ${body.reason} (action ${body.action}).`,
      },
    ],
    { timeoutMs: 20000, maxTokens: 1500, temperature: 0.3, json: true },
  );

  if (!result) return NextResponse.json(fallback(body));
  try {
    const p = JSON.parse(result.content) as Record<string, unknown>;
    if (typeof p.headline !== "string" || typeof p.reason !== "string" || !p.headline || !p.reason) {
      return NextResponse.json(fallback(body));
    }
    return NextResponse.json({
      headline: p.headline,
      reason: p.reason,
      action: typeof p.action === "string" ? p.action : body.action,
      impact: typeof p.impact === "string" ? p.impact : "",
      language: lang,
      fallback: false,
      model: result.model,
    });
  } catch {
    return NextResponse.json(fallback(body));
  }
}
