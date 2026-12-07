import "server-only";
import type { ModelProvider } from "@/lib/models";

// Keep live inference disabled until the app has visible age-appropriate AI disclosures
// and a durable AI-specific reporting and escalation path. Do not enable via env alone.
export const minorLiveSafetyReady = false;

export function providerAllowedForCurrentWorkspace(provider: ModelProvider) {
  if (!minorLiveSafetyReady) return false;
  // Anthropic and xAI need separate account and safeguards review before use here.
  return provider === "openai";
}

export function providerSafetyNote(provider: ModelProvider) {
  if (provider === "google") return "Google Gemini is unavailable for this personal workspace under Google's current API terms.";
  if (provider === "xai") return "xAI live calls require an adult API account holder and applicable safeguards.";
  if (provider === "anthropic") return "Anthropic live calls require verified account requirements and safeguards for users under 18.";
  return "Live OpenAI calls are paused until age-appropriate disclosure and AI-specific reporting controls are complete.";
}
