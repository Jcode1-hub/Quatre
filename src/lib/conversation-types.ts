import type { Mode } from "@/lib/models";

export type ResponseItem = {
  id: string;
  model: string;
  provider: string;
  content: string;
  status: "waiting" | "thinking" | "complete" | "error";
  latencyMs?: number;
  perspective?: string;
  phase?: "perspective" | "reply";
  demo: boolean;
  error?: string;
};

const responseStatuses = ["waiting", "thinking", "complete", "error"] as const;

export function normalizeResponseStatus(status: unknown, content: unknown): ResponseItem["status"] {
  if (typeof status === "string" && responseStatuses.includes(status as ResponseItem["status"])) {
    return status as ResponseItem["status"];
  }

  return typeof content === "string" && content.length > 0 ? "complete" : "error";
}

export type Turn = {
  id: string;
  prompt: string;
  requestedMode: Mode;
  mode: Mode;
  explanation?: string;
  responses: ResponseItem[];
  synthesis: string | null;
  synthesisDemo?: boolean;
  synthesisError?: string;
  contextIncluded?: boolean;
  sharedContextProviders?: string[];
  streaming: boolean;
};
export type Conversation = { id: string; title: string; turns: Turn[] };

export type ConversationCoordination = {
  turnId?: string;
  requestedMode?: Mode;
  mode?: Mode;
  kind?: "prompt" | "response" | "synthesis";
  status?: ResponseItem["status"];
  error?: string;
  synthesisError?: string;
  demo?: boolean;
  latencyMs?: number;
  explanation?: string;
  displayModel?: string;
  perspective?: string;
  phase?: "perspective" | "reply";
  contextIncluded?: boolean;
  sharedContextProviders?: string[];
};
