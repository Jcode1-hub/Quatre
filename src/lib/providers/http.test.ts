import { describe, expect, it } from "vitest";
import { throwProviderHttpError, throwProviderStreamError } from "./http";

describe("provider error handling", () => {
  it("explains unavailable model errors without hiding the HTTP status", async () => {
    await expect(throwProviderHttpError(new Response("{}", { status: 404 }), "OpenAI"))
      .rejects.toThrow("OpenAI: The configured model was not found or is not available to this API account. (HTTP 404).");
  });

  it("reports provider quota errors clearly", async () => {
    await expect(throwProviderHttpError(new Response("{}", { status: 429 }), "Anthropic"))
      .rejects.toThrow("Anthropic: The provider rate limit or account quota was reached. (HTTP 429).");
  });

  it("redacts credentials echoed in provider error details", async () => {
    const response = new Response(JSON.stringify({ error: { message: "Rejected xai-1234567890abcdefghijklmnop" } }), { status: 401 });
    await expect(throwProviderHttpError(response, "xAI"))
      .rejects.toThrow("xAI: The configured API key was rejected or lacks permission. Rejected [redacted] (HTTP 401).");
  });

  it("does not swallow an error delivered inside an SSE stream", () => {
    expect(() => throwProviderStreamError({ type: "response.failed", response: { error: { message: "Model stopped" } } }, "OpenAI"))
      .toThrow("OpenAI: Model stopped");
  });
});
