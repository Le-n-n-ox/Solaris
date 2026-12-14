/** Server-only NVIDIA helper. Reads the key from the repo-root .env. Never logs it. */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface NvidiaConfig {
  key: string;
  baseUrl: string;
  model: string;
}

/** Default fallback chain (verified working 2026-12-14; fastest first). */
export const DEFAULT_FALLBACK_MODEL_IDS = [
  "nvidia/nemotron-3.5-super-vl-120b-a12b",
  "nvidia/nemotron-3-ultra-550b-a55b",
  "nvidia/nemotron-3.5-lightning-30b-a3b",
] as const;

/** Last model id that returned usable content; tried first next time. */
let lastGoodModel: string | null = null;

/** Test hook: reset the in-memory sticky-model cache. */
export function resetLastGoodModel(): void {
  lastGoodModel = null;
}

function parseEnvFile(path: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!existsSync(path)) return out;
  for (const raw of readFileSync(path, "utf8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const eq = line.indexOf("=");
    out[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
  }
  return out;
}

export function nvidiaConfig(): NvidiaConfig | null {
  const file = parseEnvFile(join(process.cwd(), "..", ".env"));
  const key = process.env.NVIDIA_API_KEY ?? file.NVIDIA_API_KEY ?? "";
  const baseUrl =
    process.env.NVIDIA_BASE_URL ?? file.NVIDIA_BASE_URL ?? "https://integrate.api.nvidia.com/v1";
  const model = process.env.NVIDIA_MODEL_ID ?? file.NVIDIA_MODEL_ID ?? "";
  if (!key || !model) return null;
  return { key, baseUrl: baseUrl.replace(/\/$/, ""), model };
}

function fallbackIds(): string[] {
  const file = parseEnvFile(join(process.cwd(), "..", ".env"));
  const raw = process.env.NVIDIA_FALLBACK_MODEL_IDS ?? file.NVIDIA_FALLBACK_MODEL_IDS ?? "";
  if (raw.trim()) return raw.split(",").map((m) => m.trim()).filter(Boolean);
  return [...DEFAULT_FALLBACK_MODEL_IDS];
}

/** Ordered candidate model ids: primary, then env list or defaults, sticky winner first. */
export function modelChain(primary: string): string[] {
  const chain = [primary, ...fallbackIds()].filter(Boolean);
  const deduped = [...new Set(chain)];
  if (lastGoodModel && deduped.includes(lastGoodModel)) {
    return [lastGoodModel, ...deduped.filter((m) => m !== lastGoodModel)];
  }
  return deduped;
}

/** Remove <think>...</think> reasoning blocks from completion content. */
export function stripThink(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

/** Short display label, e.g. "nvidia/nemotron-3.5-super-vl-120b-a12b" -> "nemotron-3.5-super". */
export function shortModelName(modelId: string): string {
  const name = modelId.split("/").pop() ?? modelId;
  const parts = name.split("-");
  return parts.length > 3 ? parts.slice(0, 3).join("-") : name;
}

export interface ChatMsg {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface NvidiaResult {
  content: string;
  model: string;
}

/**
 * Run the model fallback chain. Returns the assistant content plus the id of
 * the model that answered, or null on total failure (incl. empty content).
 */
export async function nvidiaChatWithModel(
  messages: ChatMsg[],
  opts: { timeoutMs: number; maxTokens: number; temperature: number; json?: boolean },
): Promise<NvidiaResult | null> {
  const cfg = nvidiaConfig();
  if (!cfg) return null;
  for (const model of modelChain(cfg.model)) {
    try {
      const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.key}` },
        body: JSON.stringify({
          model,
          messages,
          temperature: opts.temperature,
          max_tokens: opts.maxTokens,
          // Live-tested 2026-12-14: ~3-5x faster on nemotron-3.5, valid JSON kept.
          chat_template_kwargs: { enable_thinking: false },
          ...(opts.json ? { response_format: { type: "json_object" } } : {}),
        }),
        signal: AbortSignal.timeout(opts.timeoutMs),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as { choices?: { message?: { content?: string | null } }[] };
      const raw = data.choices?.[0]?.message?.content;
      if (typeof raw !== "string" || raw.trim().length === 0) continue;
      const content = stripThink(raw);
      if (content.length === 0) continue;
      lastGoodModel = model;
      return { content, model };
    } catch {
      continue;
    }
  }
  return null;
}

/** Returns the assistant content, or null on any failure (incl. content=None). */
export async function nvidiaChat(
  messages: ChatMsg[],
  opts: { timeoutMs: number; maxTokens: number; temperature: number; json?: boolean },
): Promise<string | null> {
  const r = await nvidiaChatWithModel(messages, opts);
  return r ? r.content : null;
}
