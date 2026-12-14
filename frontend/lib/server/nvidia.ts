/** Server-only NVIDIA helper. Reads the key from the repo-root .env. Never logs it. */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface NvidiaConfig {
  key: string;
  baseUrl: string;
  model: string;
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

export interface ChatMsg {
  role: "system" | "user" | "assistant";
  content: string;
}

/** Returns the assistant content, or null on any failure (incl. content=None). */
export async function nvidiaChat(
  messages: ChatMsg[],
  opts: { timeoutMs: number; maxTokens: number; temperature: number; json?: boolean },
): Promise<string | null> {
  const cfg = nvidiaConfig();
  if (!cfg) return null;
  try {
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.key}` },
      body: JSON.stringify({
        model: cfg.model,
        messages,
        temperature: opts.temperature,
        max_tokens: opts.maxTokens,
        ...(opts.json ? { response_format: { type: "json_object" } } : {}),
      }),
      signal: AbortSignal.timeout(opts.timeoutMs),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: { message?: { content?: string | null } }[] };
    const content = data.choices?.[0]?.message?.content;
    return typeof content === "string" && content.length > 0 ? content : null;
  } catch {
    return null;
  }
}
