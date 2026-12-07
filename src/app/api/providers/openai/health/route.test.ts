import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ apiKey: "test-openai-secret", model: "gpt-6.2-astra", hasSupabase: true, user: true, getSupabaseServerClient: vi.fn() }));

vi.mock("@/lib/env", () => ({
  get env() { return { OPENAI_API_KEY: mocks.apiKey || undefined, OPENAI_MODEL_ID: mocks.model || undefined }; },
  get hasSupabase() { return mocks.hasSupabase; },
}));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServerClient: mocks.getSupabaseServerClient,
}));

import { POST } from "./route";

function request(headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/providers/openai/health", { method: "POST", headers });
}

describe("OpenAI credential-only health check", () => {
  afterEach(() => vi.unstubAllGlobals());

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.apiKey = "test-openai-secret";
    mocks.model = "gpt-6.2-astra";
    mocks.hasSupabase = true;
    mocks.user = true;
    mocks.getSupabaseServerClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user: mocks.user ? { id: "test-user" } : null }, error: null }) } });
  });

  it("requires an authenticated same-origin request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    mocks.user = false;
    const unauthenticated = await POST(request());
    expect(unauthenticated.status).toBe(401);
    const crossOrigin = await POST(request({ Origin: "https://other.example" }));
    expect(crossOrigin.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("checks model access without generating a response or returning the key", async () => {
    const calls: { url: string; method?: string; authorization: string | null }[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), method: init?.method, authorization: new Headers(init?.headers).get("authorization") });
      return Response.json({ id: "gpt-6.2-astra", object: "model" });
    });
    const response = await POST(request({ Origin: "http://localhost" }));
    const body = await response.json() as Record<string, unknown>;
    expect(calls).toEqual([{ url: "https://api.openai.com/v1/models/gpt-6.2-astra", method: "GET", authorization: "Bearer test-openai-secret" }]);
    expect(body).toMatchObject({ status: "connected", model: "gpt-6.2-astra", apiKeyAuthenticated: true, modelListed: true, responsesEndpointTested: false, generationTested: false });
    expect(JSON.stringify(body)).not.toContain("test-openai-secret");
  });

  it("returns an unconfigured state without contacting OpenAI", async () => {
    mocks.apiKey = "";
    const response = await POST(request());
    const body = await response.json() as Record<string, unknown>;
    expect(body).toMatchObject({ status: "not_configured", model: "gpt-6.2-astra", apiKeyAuthenticated: false, generationTested: false });
  });
});
