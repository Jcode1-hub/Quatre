export const modes = ["solo", "compare", "panel", "auto"] as const;
export type Mode = (typeof modes)[number];
export type ModelProvider = "openai" | "anthropic" | "google" | "xai";
export type Model = {
  id: string;
  provider: ModelProvider;
  providerName: string;
  name: string;
  description: string;
  capabilities: string[];
  envKey: string;
  apiModel: string;
  supportsReasoning: boolean;
  modalities: ("text" | "image")[];
  freeTierEligible: boolean;
  freeTierAvailable?: boolean;
  freeTierEligibilityNote?: string;
  contextWindow?: number;
  modelIdEnvKey?: string;
  availabilityNote?: string;
};

export const modelRegistry: Model[] = [
  { id: "openai-default", provider: "openai", providerName: "OpenAI", name: "GPT-6.2 Astra", description: "OpenAI's flagship model for complex reasoning and coding.", capabilities: ["writing", "reasoning", "coding", "streaming"], envKey: "OPENAI_API_KEY", modelIdEnvKey: "OPENAI_MODEL_ID", apiModel: "gpt-6.2-astra", supportsReasoning: true, modalities: ["text"], freeTierEligible: false },
  { id: "anthropic-default", provider: "anthropic", providerName: "Anthropic", name: "Claude Sonnet 5.5", description: "A balanced model for writing, reasoning, and coding.", capabilities: ["writing", "reasoning", "coding", "streaming"], envKey: "ANTHROPIC_API_KEY", modelIdEnvKey: "ANTHROPIC_MODEL_ID", apiModel: "claude-sonnet-5-5", supportsReasoning: false, modalities: ["text"], freeTierEligible: false, availabilityNote: "Live calls are disabled until this account's age requirements and minor-safety safeguards are verified." },
  { id: "google-gemini-4-hydrogen", provider: "google", providerName: "Google", name: "Gemini 4 Hydrogen", description: "Unavailable for this under-18 consumer workspace under Google's Gemini API terms.", capabilities: ["writing", "reasoning", "coding", "streaming"], envKey: "GOOGLE_AI_API_KEY", apiModel: "gemini-4-hydrogen", supportsReasoning: true, modalities: ["text"], freeTierEligible: false, availabilityNote: "Google's Gemini API terms require API users to be 18+ and prohibit apps likely to be accessed by under-18s." },
  { id: "xai-default", provider: "xai", providerName: "xAI", name: "Grok 4.7", description: "A strong reasoning and coding perspective.", capabilities: ["writing", "reasoning", "coding", "streaming"], envKey: "XAI_API_KEY", modelIdEnvKey: "XAI_MODEL_ID", apiModel: "grok-4.7", supportsReasoning: false, modalities: ["text"], freeTierEligible: false, availabilityNote: "Live calls are disabled because xAI API account access requires an adult account holder." },
];

export const modesDescription: Record<Mode, string> = {
  solo: "Just answer",
  compare: "Compare answers",
  panel: "Ask several perspectives",
  auto: "Let Quatre decide",
};

export function chooseMode(prompt: string): Exclude<Mode, "auto"> {
  const text = prompt.toLowerCase();
  if (/compare|pros and cons|options|which .{0,40}better|evaluate|versus|\bvs\b|trade[- ]?off/.test(text)) return "compare";
  if (/brainstorm|perspectives|panel|debate|complex|strategy|debug|review|critique|plan a project|multiple approaches|think through/.test(text)) return "panel";
  return "solo";
}

export function chooseModel(prompt: string, availableModels: Model[]) {
  const text = prompt.toLowerCase();
  const preference: ModelProvider = /\b(code|coding|debug|typescript|python|sql|programming)\b/.test(text) ? "openai"
    : /\b(write|writing|story|essay|email|lesson|explain|teach)\b/.test(text) ? "anthropic"
      : "openai";
  return availableModels.find((model) => model.provider === preference) ?? availableModels[0];
}

export function planCoordination(prompt: string, requestedMode: Mode, selectedModel: string, availableModels: Model[], think = false) {
  const mode = requestedMode === "auto" ? chooseMode(prompt) : requestedMode;
  const available = availableModels.filter((model) => model.provider === "openai" || model.provider === "anthropic");
  const selected = requestedMode === "auto" ? (think ? available.find((item) => item.supportsReasoning) ?? chooseModel(prompt, available) : chooseModel(prompt, available)) : available.find((item) => item.id === selectedModel) ?? available[0];
  const participants = mode === "solo" ? (selected ? [selected] : []) : available;
  const modeExplanation = mode === "solo" ? "This looks like a focused question, so one model can answer directly." : mode === "compare" ? "You asked to weigh alternatives, so each available model will answer independently." : "This task benefits from more than one perspective, so Quatre will coordinate a small panel.";
  const modelExplanation = requestedMode === "auto" && mode === "solo" && selected ? ` Quatre chose ${selected.name} for its fit with this request.` : "";
  return { mode, participants, explanation: `${modeExplanation}${modelExplanation}` };
}
