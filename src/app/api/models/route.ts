import { NextResponse } from "next/server";
import { availableModels } from "@/lib/providers";

export const runtime = "nodejs";

export async function GET() {
  const models = availableModels().map(({ id, provider, providerName, name, description, capabilities, supportsReasoning, modalities }) => ({ id, provider, providerName, name, description, capabilities, supportsReasoning, modalities, available: true }));
  return NextResponse.json({ models }, { headers: { "Cache-Control": "no-store" } });
}
