import { llmModelFromEnv, llmProviderFromEnv } from "../env";
import { userKvGet, userKvSet } from "../store";
import type { LlmProviderId } from "../types";
import { getProvider, listProviderStatus } from "./providers";

export type LlmRuntimeSettings = {
  provider: LlmProviderId;
  model: string;
};

export function getLlmSettings(): LlmRuntimeSettings {
  const provider = ((userKvGet("llm_provider") as LlmProviderId | null) ?? llmProviderFromEnv()) as LlmProviderId;
  const resolved = getProvider(provider) ? provider : "xai";
  const model = userKvGet("llm_model") ?? llmModelFromEnv() ?? getProvider(resolved).defaultModel;
  return { provider: resolved, model };
}

export function setLlmSettings(input: { provider?: string; model?: string }): LlmRuntimeSettings {
  if (input.provider) {
    const status = listProviderStatus().find((item) => item.id === input.provider);
    if (!status) throw new Error("unknown_provider");
    if (!status.configured) throw new Error("provider_not_configured");
    userKvSet("llm_provider", status.id);
    if (!input.model) userKvSet("llm_model", status.defaultModel);
  }
  if (input.model) {
    const model = input.model.trim().slice(0, 80);
    if (!/^[\w.:-]+$/.test(model)) throw new Error("invalid_model");
    userKvSet("llm_model", model);
  }
  return getLlmSettings();
}

export function chatEnabled(): boolean {
  const settings = getLlmSettings();
  return getProvider(settings.provider).isConfigured();
}
