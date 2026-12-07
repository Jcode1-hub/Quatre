import { env } from "@/lib/env";
import type { ProviderAdapter, ProviderRequest } from "./types";
import { readEventStream } from "./sse";
import { providerRequestSignal, throwProviderHttpError, throwProviderStreamError } from "./http";

export const anthropicProvider: ProviderAdapter = {
  async *stream({ model, prompt, system, history = [], signal }: ProviderRequest) {
    if (!env.ANTHROPIC_API_KEY) throw new Error("Anthropic API key is not configured on the server.");
    const response = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", signal: providerRequestSignal(signal), headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "Content-Type": "application/json" }, body: JSON.stringify({ model: model.apiModel, max_tokens: 2048, stream: true, system, messages: [...history, { role: "user", content: prompt }] }) });
    if (!response.ok) await throwProviderHttpError(response, "Anthropic");
    let completed = false;
    for await (const data of readEventStream(response)) {
      let event: { type?: string; delta?: { text?: unknown }; [key: string]: unknown };
      try { event = JSON.parse(data); } catch { continue; }
      throwProviderStreamError(event, "Anthropic");
      if (event.type === "message_stop") completed = true;
      if (event.type === "content_block_delta" && typeof event.delta?.text === "string") yield event.delta.text;
    }
    if (!completed && !signal?.aborted) throw new Error("Anthropic: The response stream ended before completion.");
  },
  async generate(request) {
    const started = Date.now(); let content = "";
    try { for await (const part of this.stream(request)) content += part; return { provider: "Anthropic", model: request.model.name, content, latencyMs: Date.now() - started, status: "complete" }; }
    catch (error) { return { provider: "Anthropic", model: request.model.name, content, latencyMs: Date.now() - started, status: "error", error: error instanceof Error ? error.message : "Provider request failed." }; }
  },
};
