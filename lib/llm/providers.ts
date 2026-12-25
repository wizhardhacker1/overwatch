import { llmBaseUrlFromEnv, optionalEnv } from "../env";
import { currentUser } from "../request-context";
import { getLlmKeyForUser } from "../secrets";
import type { LlmProviderId } from "../types";
import type { LlmCompleteInput, LlmProvider, LlmStreamEvent } from "./types";

function keyFor(id: LlmProviderId): string | undefined {
  if (currentUser()) {
    const userKey = getLlmKeyForUser();
    if (userKey) return userKey;
  }
  if (optionalEnv("LLM_API_KEY")) return optionalEnv("LLM_API_KEY");
  if (id === "xai") return optionalEnv("XAI_API_KEY");
  if (id === "openai") return optionalEnv("OPENAI_API_KEY");
  if (id === "anthropic") return optionalEnv("ANTHROPIC_API_KEY");
  if (id === "ollama" || id === "openai_compatible") return optionalEnv("LLM_API_KEY") ?? optionalEnv("OPENAI_API_KEY");
  return undefined;
}

function assertSafeBaseUrl(raw: string, allowHttpLocal: boolean): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("invalid_llm_base_url");
  }
  const local = url.hostname === "127.0.0.1" || url.hostname === "localhost";
  if (url.protocol === "https:") return raw.replace(/\/$/, "");
  if (allowHttpLocal && url.protocol === "http:" && local) return raw.replace(/\/$/, "");
  throw new Error("llm_base_url_blocked");
}

async function* parseOpenAiStream(response: Response): AsyncGenerator<LlmStreamEvent> {
  if (!response.ok || !response.body) {
    throw new Error(`llm_http_${response.status}`);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let promptTokens = 0;
  let completionTokens = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n");
    buffer = parts.pop() ?? "";
    for (const line of parts) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const data = trimmed.slice(5).trim();
      if (data === "[DONE]") continue;
      try {
        const json = JSON.parse(data) as {
          choices?: Array<{ delta?: { content?: string }; finish_reason?: string | null }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        const text = json.choices?.[0]?.delta?.content;
        if (text) yield { type: "delta", text };
        const finish = json.choices?.[0]?.finish_reason;
        if (finish) yield { type: "finish", reason: finish };
        if (json.usage) {
          promptTokens = json.usage.prompt_tokens ?? promptTokens;
          completionTokens = json.usage.completion_tokens ?? completionTokens;
        }
      } catch {
        /* ignore malformed chunks */
      }
    }
  }
  if (promptTokens || completionTokens) {
    yield { type: "usage", promptTokens, completionTokens };
  }
}

function openAiCompatible(id: LlmProviderId, label: string, defaultBaseUrl: string, defaultModel: string, requiresKey: boolean): LlmProvider {
  return {
    id,
    label,
    defaultModel,
    defaultBaseUrl,
    requiresKey,
    isConfigured: () => (requiresKey ? Boolean(keyFor(id)) : true) && Boolean(resolveBase(id, defaultBaseUrl)),
    resolveBaseUrl: () => resolveBase(id, defaultBaseUrl),
    async *stream(input: LlmCompleteInput) {
      const fetchImpl = input.fetchImpl ?? fetch;
      const base = resolveBase(id, defaultBaseUrl);
      const key = keyFor(id);
      const request = (jsonMode: boolean) =>
        fetchImpl(`${base}/chat/completions`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(key ? { authorization: `Bearer ${key}` } : {}),
          },
          body: JSON.stringify({
            model: input.model,
            messages: input.messages,
            max_tokens: input.maxTokens,
            stream: true,
            stream_options: { include_usage: true },
            ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
          }),
        });
      let response = await request(Boolean(input.json));
      if (input.json && response.status === 400) response = await request(false);
      yield* parseOpenAiStream(response);
    },
  };
}

function resolveBase(id: LlmProviderId, fallback: string): string {
  const override = llmBaseUrlFromEnv();
  if (override) return assertSafeBaseUrl(override, true);
  return assertSafeBaseUrl(fallback, id === "ollama");
}

async function* anthropicStream(input: LlmCompleteInput): AsyncGenerator<LlmStreamEvent> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const key = keyFor("anthropic");
  const base = resolveBase("anthropic", "https://api.anthropic.com");
  const systemParts = input.messages.filter((message) => message.role === "system").map((message) => message.content);
  const messages = input.messages.filter((message) => message.role !== "system");
  const system = systemParts.map((text, index) => ({
    type: "text" as const,
    text,
    ...(index === 0 ? { cache_control: { type: "ephemeral" as const } } : {}),
  }));
  const response = await fetchImpl(`${base}/v1/messages`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": key ?? "",
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: input.model,
      max_tokens: input.maxTokens,
      system,
      messages,
      stream: true,
    }),
  });
  if (!response.ok || !response.body) throw new Error(`llm_http_${response.status}`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let promptTokens = 0;
  let completionTokens = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n");
    buffer = parts.pop() ?? "";
    for (const line of parts) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      try {
        const json = JSON.parse(trimmed.slice(5).trim()) as {
          type?: string;
          delta?: { text?: string };
          usage?: { input_tokens?: number; output_tokens?: number };
          message?: { usage?: { input_tokens?: number; output_tokens?: number } };
        };
        if (json.delta?.text) yield { type: "delta", text: json.delta.text };
        const stop = (json as { delta?: { stop_reason?: string } }).delta?.stop_reason;
        if (stop) yield { type: "finish", reason: stop === "max_tokens" ? "length" : stop };
        const usage = json.usage ?? json.message?.usage;
        if (usage) {
          promptTokens = usage.input_tokens ?? promptTokens;
          completionTokens = usage.output_tokens ?? completionTokens;
        }
      } catch {
        /* ignore */
      }
    }
  }
  if (promptTokens || completionTokens) yield { type: "usage", promptTokens, completionTokens };
}

export const PROVIDERS: Record<LlmProviderId, LlmProvider> = {
  xai: openAiCompatible("xai", "xAI Grok", "https://api.grok.com/v1", "grok-4.7", true),
  openai: openAiCompatible("openai", "OpenAI", "https://api.openai.com/v1", "gpt-4.1-mini", true),
  anthropic: {
    id: "anthropic",
    label: "Anthropic",
    defaultModel: "claude-sonnet-4-5",
    defaultBaseUrl: "https://api.anthropic.com",
    requiresKey: true,
    isConfigured: () => Boolean(keyFor("anthropic")),
    resolveBaseUrl: () => resolveBase("anthropic", "https://api.anthropic.com"),
    stream: anthropicStream,
  },
  ollama: openAiCompatible("ollama", "Ollama", "http://127.0.0.1:11434/v1", "llama3.2", false),
  openai_compatible: openAiCompatible("openai_compatible", "OpenAI-compatible", "https://api.grok.com/v1", "grok-4.7", true),
};

export function getProvider(id: LlmProviderId): LlmProvider {
  return PROVIDERS[id];
}

export function listProviderStatus() {
  return (Object.values(PROVIDERS) as LlmProvider[]).map((provider) => ({
    id: provider.id,
    label: provider.label,
    configured: provider.isConfigured(),
    defaultModel: provider.defaultModel,
    requiresKey: provider.requiresKey,
  }));
}
