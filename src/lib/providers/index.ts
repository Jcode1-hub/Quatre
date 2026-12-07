import "server-only";
import { env, hasSupabase } from "@/lib/env";
import { isConfigured } from "@/lib/config";
import { modelRegistry, type Model, type ModelProvider } from "@/lib/models";
import { anthropicProvider } from "./anthropic";
import { openAIProvider } from "./openai";
import { xaiProvider } from "./xai";
import { providerAllowedForCurrentWorkspace, providerSafetyNote } from "./minor-safety";
import type { ProviderAdapter } from "./types";

export * from "./types";
const adapters: Partial<Record<ModelProvider, ProviderAdapter>> = { openai: openAIProvider, anthropic: anthropicProvider, xai: xaiProvider };

export function availableModels(): Model[] {
  const configured = env as Record<string, unknown>;
  return modelRegistry.filter((model) => {
    if (!providerAllowedForCurrentWorkspace(model.provider)) return false;
    const secret = configured[model.envKey];
    return typeof secret === "string" && isConfigured(secret);
  }).map((model) => {
    const configuredId = configured[model.modelIdEnvKey ?? ""];
    const apiModel = typeof configuredId === "string" ? configuredId : model.apiModel;
    return { ...model, apiModel, name: apiModel === model.apiModel ? model.name : `${model.providerName} (${apiModel})` };
  });
}

export function modelsForClient() {
  const liveModels = availableModels();
  const available = new Set(liveModels.map((model) => model.id));
  const configured = env as Record<string, unknown>;
  return modelRegistry.map((model) => {
    const blocked = !providerAllowedForCurrentWorkspace(model.provider) || !adapters[model.provider];
    const keyConfigured = typeof configured[model.envKey] === "string" && isConfigured(configured[model.envKey] as string);
    const keyAndAuthConfigured = !blocked && keyConfigured && hasSupabase && available.has(model.id);
    const activeModel = liveModels.find((item) => item.id === model.id);
    const availability = blocked ? "blocked" : !keyConfigured ? "missing-key" : !hasSupabase ? "missing-auth" : keyAndAuthConfigured ? "configured" : "missing-key";
    const availabilityNote = blocked ? (model.availabilityNote ?? providerSafetyNote(model.provider))
      : availability === "configured" ? "Credentials and sign-in are configured; upstream model access has not been verified."
        : availability === "missing-auth" ? "Configure Supabase authentication before enabling live provider calls."
          : undefined;
    return { id: model.id, provider: model.provider, providerName: model.providerName, name: activeModel?.name ?? model.name, description: model.description, capabilities: model.capabilities, modalities: model.modalities, supportsReasoning: model.supportsReasoning, freeTierEligible: model.freeTierEligible, freeTierAvailable: model.freeTierAvailable ?? false, freeTierEligibilityNote: model.freeTierEligibilityNote, contextWindow: model.contextWindow, availability, availabilityNote, available: availability === "configured" };
  });
}

export function providerFor(model: Model) {
  if (!providerAllowedForCurrentWorkspace(model.provider)) throw new Error(providerSafetyNote(model.provider));
  const adapter = adapters[model.provider];
  if (!adapter) throw new Error(`${model.providerName} is unavailable for this workspace under its current API terms.`);
  return adapter;
}
