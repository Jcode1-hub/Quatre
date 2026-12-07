import { afterEach, describe, expect, it, vi } from "vitest";
import { modelRegistry } from "@/lib/models";
import { anthropicProvider } from "./anthropic";
import { openAIProvider } from "./openai";
import { xaiProvider } from "./xai";

vi.mock("@/lib/env", () => ({ env: { OPENAI_API_KEY: "test-openai-key", ANTHROPIC_API_KEY: "test-anthropic-key", XAI_API_KEY: "test-xai-key" } }));

function streamResponse(...events: Record<string, unknown>[]) {
  return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""), { headers: { "Content-Type": "text/event-stream" } });
}

function moderationResponse(flagged = false) {
  return Response.json({ results: [{ flagged }] });
}

describe("provider adapters use their official streaming API shapes", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses the current Responses API, moderates inputs and output, and keeps credentials server-side", async () => {
    const requests: { url: string; init?: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({ url: String(input), init });
      return String(input).endsWith("/moderations")
        ? moderationResponse()
        : streamResponse({ type: "response.output_text.delta", delta: "OpenAI" }, { type: "response.completed" });
    });
    const content: string[] = [];
    for await (const part of openAIProvider.stream({ model: modelRegistry[0], prompt: "Current prompt", history: [{ role: "user", content: "Earlier prompt" }], system: "Quatre system" })) content.push(part);
    const responseRequest = requests.find((request) => request.url.endsWith("/responses"))!;
    const body = JSON.parse(String(responseRequest.init?.body)) as { input: { role: string; content: string }[]; store: boolean; stream: boolean; model: string };
    const moderationRequests = requests.filter((request) => request.url.endsWith("/moderations"));
    expect(content.join("")).toBe("OpenAI");
    expect(responseRequest.url).toBe("https://api.openai.com/v1/responses");
    expect(new Headers(responseRequest.init?.headers).get("authorization")).toBe("Bearer test-openai-key");
    expect(body).toMatchObject({ model: "gpt-6.2-astra", store: false, stream: true, input: [{ role: "developer", content: "Quatre system" }, { role: "user", content: "Earlier prompt" }, { role: "user", content: "Current prompt" }] });
    expect(moderationRequests).toHaveLength(2);
    expect(JSON.parse(String(moderationRequests[0].init?.body))).toMatchObject({ model: "omni-moderation-latest", input: "user: Earlier prompt\n\nuser: Current prompt" });
    expect(JSON.parse(String(moderationRequests[1].init?.body))).toMatchObject({ model: "omni-moderation-latest", input: "OpenAI" });
  });

  it("blocks flagged prompts before creating a Responses request", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return moderationResponse(true);
    });
    const read = async () => {
      for await (const part of openAIProvider.stream({ model: modelRegistry[0], prompt: "Flagged prompt" })) void part;
    };
    await expect(read()).rejects.toThrow("safety filter");
    expect(calls).toEqual(["https://api.openai.com/v1/moderations"]);
  });

  it("withholds all generated text until output moderation passes", async () => {
    let moderationCalls = 0;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      if (String(input).endsWith("/moderations")) return moderationResponse(++moderationCalls === 2);
      return streamResponse({ type: "response.output_text.delta", delta: "Unsafe text" }, { type: "response.completed" });
    });
    const content: string[] = [];
    const read = async () => {
      for await (const part of openAIProvider.stream({ model: modelRegistry[0], prompt: "Safe prompt" })) content.push(part);
    };
    await expect(read()).rejects.toThrow("safety filter");
    expect(content).toEqual([]);
  });

  it("streams Anthropic Messages deltas and passes assistant history in order", async () => {
    const requests: { url: string; init?: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({ url: String(input), init });
      return streamResponse({ type: "message_start" }, { type: "content_block_delta", delta: { type: "text_delta", text: "Claude" } }, { type: "message_stop" });
    });
    const content: string[] = [];
    for await (const part of anthropicProvider.stream({ model: modelRegistry[1], prompt: "Current prompt", history: [{ role: "assistant", content: "Earlier answer" }] })) content.push(part);
    const body = JSON.parse(String(requests[0].init?.body)) as { messages: { role: string; content: string }[]; stream: boolean };
    expect(content.join("")).toBe("Claude");
    expect(requests[0].url).toBe("https://api.anthropic.com/v1/messages");
    expect(new Headers(requests[0].init?.headers).get("x-api-key")).toBe("test-anthropic-key");
    expect(new Headers(requests[0].init?.headers).get("anthropic-version")).toBe("2023-06-01");
    expect(body).toMatchObject({ stream: true, messages: [{ role: "assistant", content: "Earlier answer" }, { role: "user", content: "Current prompt" }] });
  });

  it("streams xAI Responses deltas and sends system, history, and user messages", async () => {
    const requests: { url: string; init?: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({ url: String(input), init });
      return streamResponse({ type: "response.output_text.delta", delta: "Grok" }, { type: "response.completed" });
    });
    const content: string[] = [];
    for await (const part of xaiProvider.stream({ model: modelRegistry[3], prompt: "Current prompt", system: "Quatre system", history: [{ role: "assistant", content: "Earlier answer" }] })) content.push(part);
    const body = JSON.parse(String(requests[0].init?.body)) as { input: { role: string; content: string }[]; stream: boolean };
    expect(content.join("")).toBe("Grok");
    expect(requests[0].url).toBe("https://api.x.ai/v1/responses");
    expect(new Headers(requests[0].init?.headers).get("authorization")).toBe("Bearer test-xai-key");
    expect(body).toMatchObject({ stream: true, input: [{ role: "system", content: "Quatre system" }, { role: "assistant", content: "Earlier answer" }, { role: "user", content: "Current prompt" }] });
  });
});
