import { env } from "@/lib/env";
import type { ProviderAdapter, ProviderRequest } from "./types";
import { readEventStream } from "./sse";
import { providerRequestSignal, throwProviderHttpError, throwProviderStreamError } from "./http";

export const xaiProvider: ProviderAdapter = {
  async *stream({ model, prompt, system, history = [], signal }: ProviderRequest) {
    if (!env.XAI_API_KEY) throw new Error("xAI API key is not configured on the server.");
    const input = [...(system ? [{ role: "system", content: system }] : []), ...history, { role: "user", content: prompt }];
    const response = await fetch("https://api.x.ai/v1/responses", { method: "POST", signal: providerRequestSignal(signal), headers: { Authorization: `Bearer ${env.XAI_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: model.apiModel, input, stream: true, max_output_tokens: 2048 }) });
    if (!response.ok) await throwProviderHttpError(response, "xAI");
    let completed = false;
    for await (const data of readEventStream(response)) {
      let event: { type?: string; delta?: unknown; [key: string]: unknown };
      try { event = JSON.parse(data); } catch { continue; }
      throwProviderStreamError(event, "xAI");
      if (event.type === "response.completed") completed = true;
      if (event.type === "response.output_text.delta" && typeof event.delta === "string") yield event.delta;
    }
    if (!completed && !signal?.aborted) throw new Error("xAI: The response stream ended before completion.");
  },
  async generate(request) {
    const started = Date.now(); let content = "";
    try { for await (const part of this.stream(request)) content += part; return { provider: "xAI", model: request.model.name, content, latencyMs: Date.now() - started, status: "complete" }; }
    catch (error) { return { provider: "xAI", model: request.model.name, content, latencyMs: Date.now() - started, status: "error", error: error instanceof Error ? error.message : "Provider request failed." }; }
  },
};
