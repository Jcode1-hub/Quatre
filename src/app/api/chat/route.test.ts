import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { modelRegistry } from "@/lib/models";
import type { ProviderRequest } from "@/lib/providers/types";

const mocks = vi.hoisted(() => ({
  models: [] as unknown[],
  providerFor: vi.fn(),
  getSupabaseServerClient: vi.fn(),
  calls: [] as ProviderRequest[],
  hasUser: true,
  shouldFailAnthropic: false,
}));

vi.mock("@/lib/providers", () => ({ availableModels: () => mocks.models, providerFor: mocks.providerFor }));
vi.mock("@/lib/env", () => ({ hasSupabase: true }));
vi.mock("@/lib/supabase/server", () => ({ getSupabaseServerClient: mocks.getSupabaseServerClient }));

import { POST } from "./route";

function request(body: unknown) {
  return new Request("http://localhost/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

async function readEvents(response: Response) {
  const text = await response.text();
  return text.split(/\r?\n\r?\n/).filter(Boolean).map((frame) => JSON.parse(frame.replace(/^data:\s*/, "")) as { type: string; [key: string]: unknown });
}

describe("Quatre live coordination route", () => {
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.calls = [];
    mocks.models = modelRegistry.filter((model) => model.provider === "openai" || model.provider === "anthropic");
    mocks.hasUser = true;
    mocks.shouldFailAnthropic = false;
    mocks.getSupabaseServerClient.mockResolvedValue({
      auth: { getUser: async () => ({ data: { user: mocks.hasUser ? { id: "test-user" } : null }, error: null }) },
      rpc: async () => ({ data: true, error: null }),
    });
    mocks.providerFor.mockImplementation(() => ({
      async *stream(providerRequest: ProviderRequest) {
        mocks.calls.push(providerRequest);
        if (mocks.shouldFailAnthropic && providerRequest.model.provider === "anthropic" && !providerRequest.prompt.includes("Other first-round perspectives")) throw new Error("Anthropic rate limit reached.");
        yield `${providerRequest.model.name} response`;
      },
    }));
  });

  it("requires authenticated Supabase access before live provider calls", async () => {
    mocks.hasUser = false;
    const response = await POST(request({ prompt: "Hello", mode: "solo", model: "openai-default" }));
    expect(response.status).toBe(401);
    expect(mocks.providerFor).not.toHaveBeenCalled();
  });

  it("returns a concise request error rather than producing a simulated response when no model is available", async () => {
    mocks.models = [];
    const response = await POST(request({ prompt: "Hello", mode: "solo", model: "openai-default" }));
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.error).toBe("Quatre could not complete this response. Please try again later.");
    expect(body.error).not.toContain("API key");
    expect(mocks.providerFor).not.toHaveBeenCalled();
  });

  it("uses only the selected model for Solo and keeps conversation history opt-in", async () => {
    const response = await POST(request({ prompt: "Hello", mode: "solo", model: "anthropic-default", history: [{ role: "user", content: "Earlier question" }] }));
    const events = await readEvents(response);
    expect(mocks.calls).toHaveLength(1);
    expect(mocks.calls[0].model.id).toBe("anthropic-default");
    expect(mocks.calls[0].history).toEqual([]);
    expect(events.at(-1)?.type).toBe("done");
  });

  it("runs Compare independently, streams separate model deltas, and synthesizes actual responses", async () => {
    const response = await POST(request({ prompt: "Compare these choices", mode: "compare", model: "openai-default", shareContext: true, history: [{ role: "user", content: "Earlier question" }] }));
    const events = await readEvents(response);
    expect(mocks.calls.filter((call) => call.prompt === "Compare these choices")).toHaveLength(2);
    expect(mocks.calls.find((call) => call.prompt === "Compare these choices")?.history).toEqual([{ role: "user", content: "Earlier question" }]);
    expect(events.filter((event) => event.type === "delta")).toHaveLength(2);
    expect(events.some((event) => event.type === "synthesis" && String(event.content).includes("GPT-6.2 Astra response"))).toBe(true);
    expect(events[0]).toMatchObject({ type: "plan", contextIncluded: true, sharedContextProviders: ["OpenAI", "Anthropic"] });
  });

  it("runs a peer reply round and synthesis for Panel and Auto-selected Panel", async () => {
    const response = await POST(request({ prompt: "Brainstorm different approaches and respond to the other views", mode: "auto", model: "openai-default" }));
    const events = await readEvents(response);
    expect(events[0]).toMatchObject({ type: "plan", mode: "panel" });
    const firstRoundSystems = mocks.calls.filter((call) => call.prompt === "Brainstorm different approaches and respond to the other views").map((call) => call.system);
    expect(new Set(firstRoundSystems).size).toBe(2);
    expect(firstRoundSystems.every((system) => system?.includes("first round"))).toBe(true);
    expect(mocks.calls.filter((call) => call.prompt.includes("Other first-round perspectives"))).toHaveLength(2);
    expect(mocks.calls).toHaveLength(5);
    expect(events.filter((event) => event.type === "phase" && event.phase === "reply")).toHaveLength(2);
    expect(events.some((event) => event.type === "synthesis" && String(event.content).includes("response"))).toBe(true);
  });

  it("keeps successful Compare results when one provider fails", async () => {
    mocks.shouldFailAnthropic = true;
    const response = await POST(request({ prompt: "Compare these choices", mode: "compare", model: "openai-default" }));
    const events = await readEvents(response);
    expect(events.find((event) => event.type === "model" && event.provider === "Anthropic" && event.status === "error")).toBeTruthy();
    expect(events.some((event) => event.type === "synthesis")).toBe(true);
    expect(events.at(-1)?.type).toBe("done");
  });

  it("rejects oversized requests before creating a provider stream", async () => {
    const response = await POST(request({ prompt: "x".repeat(257_000), mode: "solo", model: "openai-default" }));
    expect(response.status).toBe(413);
    expect(mocks.providerFor).not.toHaveBeenCalled();
  });
});
