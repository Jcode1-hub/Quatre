const REQUEST_TIMEOUT_MS = 120_000;

export function providerRequestSignal(signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

export async function throwProviderHttpError(response: Response, provider: string): Promise<never> {
  let detail = "";
  try {
    const body: unknown = await response.json();
    if (body && typeof body === "object") {
      const record = body as { error?: { message?: unknown } | string; message?: unknown; detail?: unknown };
      const error = typeof record.error === "string" ? record.error : record.error?.message;
      const message = typeof error === "string" ? error : record.message ?? record.detail;
      if (typeof message === "string") detail = redact(message).replace(/[\r\n\t]+/g, " ").slice(0, 240);
    }
  } catch { /* Provider error responses are not always JSON. */ }

  const status = response.status;
  const explanation = status === 401 || status === 403 ? "The configured API key was rejected or lacks permission."
    : status === 404 ? "The configured model was not found or is not available to this API account."
      : status === 429 ? "The provider rate limit or account quota was reached."
        : status === 402 ? "The provider account needs an active payment method or credits."
          : status >= 500 ? "The provider is temporarily unavailable."
            : status === 400 ? "The provider rejected this request."
              : "The provider could not complete this request.";
  throw new Error(`${provider}: ${explanation}${detail ? ` ${detail}` : ""} (HTTP ${status}).`);
}

export function throwProviderStreamError(event: Record<string, unknown>, provider: string) {
  if (event.type !== "error" && event.type !== "response.failed" && event.type !== "message.error") return;
  const response = event.response && typeof event.response === "object" ? event.response as { error?: { message?: unknown } } : undefined;
  const nested = event.error && typeof event.error === "object" ? event.error as { message?: unknown } : undefined;
  const message = typeof nested?.message === "string" ? nested.message : typeof response?.error?.message === "string" ? response.error.message : typeof event.message === "string" ? event.message : "The provider ended the stream with an error.";
  throw new Error(`${provider}: ${redact(message).replace(/[\r\n\t]+/g, " ").slice(0, 240)}`);
}

function redact(value: string) {
  return value.replace(/\b(?:sk-[A-Za-z0-9_-]{12,}|xai-[A-Za-z0-9_-]{12,})\b/g, "[redacted]").replace(/Bearer\s+\S+/gi, "Bearer [redacted]");
}
