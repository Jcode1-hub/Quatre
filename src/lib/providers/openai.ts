import { env } from "@/lib/env";
import type { ProviderAdapter, ProviderRequest } from "./types";
import { readEventStream } from "./sse";
import { providerRequestSignal, throwProviderHttpError, throwProviderStreamError } from "./http";

export const openAIProvider: ProviderAdapter = {
  async *stream({ model, prompt, system, history = [], signal, think = false }: ProviderRequest) {
    if (!env.OPENAI_API_KEY) throw new Error("OpenAI API key is not configured on the server.");
    const auth = { Authorization: `Bearer ${env.OPENAI_API_KEY}`, "Content-Type": "application/json" };
    const requestSignal = providerRequestSignal(signal);
    const userContext = [...history.map((message) => `${message.role}: ${message.content}`), `user: ${prompt}`].join("\n\n");
    await moderateText(userContext, auth, requestSignal);
    const input = [{ role: "developer", content: system ?? "" }, ...history, { role: "user", content: prompt }];
    const response = await fetch("https://api.openai.com/v1/responses", { method: "POST", signal: requestSignal, headers: auth, body: JSON.stringify({ model: model.apiModel, stream: true, store: false, max_output_tokens: 2048, input, ...(think && model.supportsReasoning ? { reasoning: { effort: "high" } } : {}) }) });
    if (!response.ok) await throwProviderHttpError(response, "OpenAI");
    let completed = false;
    const output: string[] = [];
    for await (const data of readEventStream(response)) {
      let chunk: { type?: string; delta?: unknown; choices?: Array<{ delta?: { content?: unknown } }>; [key: string]: unknown };
      try { chunk = JSON.parse(data); } catch { continue; }
      throwProviderStreamError(chunk, "OpenAI");
      if (chunk.type === "response.completed") completed = true;
      const text = chunk.type === "response.output_text.delta" ? chunk.delta : chunk.choices?.[0]?.delta?.content;
      if (typeof text === "string") output.push(text);
    }
    if (!completed && !signal?.aborted) throw new Error("OpenAI: The response stream ended before completion.");
    await moderateText(output.join(""), auth, requestSignal);
    for (const part of output) {
      if (signal?.aborted) return;
      yield part;
    }
  },
  async generate(request) {
    const started = Date.now(); let content = "";
    try { for await (const part of this.stream(request)) content += part; return { provider: "OpenAI", model: request.model.name, content, latencyMs: Date.now() - started, status: "complete" }; }
    catch (error) { return { provider: "OpenAI", model: request.model.name, content, latencyMs: Date.now() - started, status: "error", error: error instanceof Error ? error.message : "Provider request failed." }; }
  },
};

async function moderateText(input: string, headers: Record<string, string>, signal: AbortSignal) {
  if (!input.trim()) return;
  const response = await fetch("https://api.openai.com/v1/moderations", {
    method: "POST",
    signal,
    headers,
    body: JSON.stringify({ model: "omni-moderation-latest", input }),
  });
  if (!response.ok) await throwProviderHttpError(response, "OpenAI safety check");
  let result: unknown;
  try { result = await response.json(); } catch { throw new Error("OpenAI safety check returned an unreadable result."); }
  const first = result && typeof result === "object" && Array.isArray((result as { results?: unknown }).results)
    ? (result as { results: unknown[] }).results[0]
    : undefined;
  if (!first || typeof first !== "object" || typeof (first as { flagged?: unknown }).flagged !== "boolean") {
    throw new Error("OpenAI safety check returned an incomplete result.");
  }
  if ((first as { flagged: boolean }).flagged) {
    throw new Error("This response was paused by Quatre's safety filter. Try a different request. If someone may be in danger, contact a trusted adult or local emergency services.");
  }
}
