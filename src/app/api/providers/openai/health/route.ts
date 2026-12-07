import { NextResponse } from "next/server";
import { env, hasSupabase } from "@/lib/env";
import { modelRegistry } from "@/lib/models";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const noStore = { "Cache-Control": "no-store" };
const defaultOpenAIModel = modelRegistry.find((model) => model.provider === "openai")!;

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Use the Quatre app to check provider status." }, { status: 403, headers: noStore });
  }

  if (!hasSupabase) return NextResponse.json({ error: "Sign-in is not configured." }, { status: 503, headers: noStore });
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Sign-in is not configured." }, { status: 503, headers: noStore });
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return NextResponse.json({ error: "Sign in to check provider status." }, { status: 401, headers: noStore });

  const model = env.OPENAI_MODEL_ID ?? defaultOpenAIModel.apiModel;
  if (!env.OPENAI_API_KEY) {
    return NextResponse.json({ status: "not_configured", model, apiKeyAuthenticated: false, modelListed: false, responsesEndpointTested: false, generationTested: false }, { headers: noStore });
  }

  try {
    const response = await fetch(`https://api.openai.com/v1/models/${encodeURIComponent(model)}`, {
      method: "GET",
      signal: AbortSignal.timeout(10_000),
      headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}` },
      cache: "no-store",
    });
    if (!response.ok) {
      const status = response.status === 401 ? "invalid_credentials"
        : response.status === 403 ? "insufficient_permissions"
          : response.status === 404 ? "model_unavailable"
            : response.status === 429 ? "rate_limited"
              : "provider_unavailable";
      return NextResponse.json({ status, model, apiKeyAuthenticated: false, modelListed: false, responsesEndpointTested: false, generationTested: false }, { headers: noStore });
    }

    const modelInfo: unknown = await response.json().catch(() => null);
    const modelListed = Boolean(modelInfo && typeof modelInfo === "object" && (modelInfo as { id?: unknown }).id === model);
    return NextResponse.json({ status: modelListed ? "connected" : "model_unavailable", model, apiKeyAuthenticated: true, modelListed, responsesEndpointTested: false, generationTested: false }, { headers: noStore });
  } catch {
    return NextResponse.json({ status: "provider_unavailable", model, apiKeyAuthenticated: false, modelListed: false, responsesEndpointTested: false, generationTested: false }, { headers: noStore });
  }
}
