import type { ChatMessage, LlmProviderId } from "../types";

export type LlmStreamEvent =
  | { type: "delta"; text: string }
  | { type: "usage"; promptTokens: number; completionTokens: number };

export type LlmCompleteInput = {
  messages: ChatMessage[];
  model: string;
  maxTokens: number;
  fetchImpl?: typeof fetch;
};

export type LlmProvider = {
  id: LlmProviderId;
  label: string;
  defaultModel: string;
  defaultBaseUrl: string;
  requiresKey: boolean;
  isConfigured: () => boolean;
  resolveBaseUrl: () => string;
  stream: (input: LlmCompleteInput) => AsyncGenerator<LlmStreamEvent>;
};
