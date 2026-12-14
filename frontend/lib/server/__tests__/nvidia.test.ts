/** NVIDIA fallback-chain unit tests: mocked fetch, no network. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_FALLBACK_MODEL_IDS,
  modelChain,
  nvidiaChatWithModel,
  resetLastGoodModel,
  shortModelName,
  stripThink,
} from "../nvidia";

function ok(content: string | null): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
}

function httpError(status = 400): Response {
  return new Response(JSON.stringify({ detail: "bad model" }), { status });
}

beforeEach(() => {
  process.env.NVIDIA_API_KEY = "test-key";
  process.env.NVIDIA_BASE_URL = "https://test.invalid/v1";
  process.env.NVIDIA_MODEL_ID = "nvidia/primary-model";
  delete process.env.NVIDIA_FALLBACK_MODEL_IDS;
  resetLastGoodModel();
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.NVIDIA_API_KEY;
  delete process.env.NVIDIA_BASE_URL;
  delete process.env.NVIDIA_MODEL_ID;
  delete process.env.NVIDIA_FALLBACK_MODEL_IDS;
  resetLastGoodModel();
});

describe("modelChain", () => {
  it("tries the primary first, then the built-in defaults", () => {
    expect(modelChain("nvidia/primary-model")).toEqual([
      "nvidia/primary-model",
      ...DEFAULT_FALLBACK_MODEL_IDS,
    ]);
  });

  it("honours NVIDIA_FALLBACK_MODEL_IDS when set", () => {
    process.env.NVIDIA_FALLBACK_MODEL_IDS = "custom/a, custom/b";
    expect(modelChain("nvidia/primary-model")).toEqual([
      "nvidia/primary-model",
      "custom/a",
      "custom/b",
    ]);
  });
});

describe("nvidiaChatWithModel", () => {
  const MSG = [{ role: "user" as const, content: "hi" }];
  const OPTS = { timeoutMs: 5000, maxTokens: 1500, temperature: 0.2 };

  it("returns content plus the winning model id", async () => {
    const fetch = vi.fn(async () => ok("hello"));
    vi.stubGlobal("fetch", fetch);
    const r = await nvidiaChatWithModel(MSG, OPTS);
    expect(r).toEqual({ content: "hello", model: "nvidia/primary-model" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("falls through to the first working default on HTTP errors", async () => {
    const seen: string[] = [];
    const fetch = vi.fn(async (url: string, init: { body: string }) => {
      const model = (JSON.parse(init.body) as { model: string }).model;
      seen.push(model);
      return model === "nvidia/primary-model" ? httpError() : ok("recovered");
    });
    vi.stubGlobal("fetch", fetch);
    const r = await nvidiaChatWithModel(MSG, OPTS);
    expect(r?.content).toBe("recovered");
    expect(r?.model).toBe(DEFAULT_FALLBACK_MODEL_IDS[0]);
    expect(seen).toEqual(["nvidia/primary-model", DEFAULT_FALLBACK_MODEL_IDS[0]]);
  });

  it("treats null content as failure and tries the next model", async () => {
    const fetch = vi.fn(async (url: string, init: { body: string }) => {
      const model = (JSON.parse(init.body) as { model: string }).model;
      if (model === "nvidia/primary-model") return httpError();
      if (model === DEFAULT_FALLBACK_MODEL_IDS[0]) return ok(null);
      return ok("second fallback wins");
    });
    vi.stubGlobal("fetch", fetch);
    const r = await nvidiaChatWithModel(MSG, OPTS);
    expect(r).toEqual({ content: "second fallback wins", model: DEFAULT_FALLBACK_MODEL_IDS[1] });
  });

  it("strips <think> blocks and remembers the winner (sticky first)", async () => {
    const seen: string[] = [];
    const fetch = vi.fn(async (url: string, init: { body: string }) => {
      const model = (JSON.parse(init.body) as { model: string }).model;
      seen.push(model);
      if (model === "nvidia/primary-model") return httpError();
      return ok("<think>secret reasoning</think>visible answer");
    });
    vi.stubGlobal("fetch", fetch);
    const first = await nvidiaChatWithModel(MSG, OPTS);
    expect(first?.content).toBe("visible answer");
    expect(first?.model).toBe(DEFAULT_FALLBACK_MODEL_IDS[0]);
    const second = await nvidiaChatWithModel(MSG, OPTS);
    expect(second?.model).toBe(DEFAULT_FALLBACK_MODEL_IDS[0]);
    // Second call goes straight to the sticky winner.
    expect(seen[seen.length - 1]).toBe(DEFAULT_FALLBACK_MODEL_IDS[0]);
    expect(seen.filter((m) => m === "nvidia/primary-model")).toHaveLength(1);
  });

  it("returns null when every model fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => httpError(500)));
    await expect(nvidiaChatWithModel(MSG, OPTS)).resolves.toBeNull();
  });
});

describe("helpers", () => {
  it("stripThink removes reasoning blocks", () => {
    expect(stripThink("<THINK>ramble</THINK>  answer ")).toBe("answer");
  });

  it("shortModelName derives UI labels", () => {
    expect(shortModelName("nvidia/nemotron-3.5-super-vl-120b-a12b")).toBe("nemotron-3.5-super");
    expect(shortModelName("nvidia/nemotron-3-ultra-550b-a55b")).toBe("nemotron-3-ultra");
    expect(shortModelName("plain")).toBe("plain");
  });
});
