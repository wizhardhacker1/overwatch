import { clampInt } from "./safe";
import type { LlmProviderId } from "./types";

const PROVIDERS: LlmProviderId[] = ["xai", "openai", "anthropic", "ollama", "openai_compatible"];

export function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set`);
  }
  return value;
}

export function optionalEnv(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim() ? value.trim() : undefined;
}

export function githubOwner(): string {
  return optionalEnv("GITHUB_OWNER") ?? "wizhardhacker1";
}

export function githubApiBase(): string {
  const raw = (optionalEnv("GITHUB_API_BASE") ?? "https://api.github.com").replace(/\/$/, "");
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("invalid_github_api_base");
  }
  const local = url.hostname === "127.0.0.1" || url.hostname === "localhost";
  if (url.protocol === "https:" && url.hostname === "api.github.com") return raw;
  if (local && (url.protocol === "http:" || url.protocol === "https:")) return raw;
  throw new Error("github_api_base_blocked");
}

export function githubToken(): string | undefined {
  return optionalEnv("GITHUB_TOKEN");
}

export function useSampleData(): boolean {
  return optionalEnv("OVERWATCH_SAMPLE_DATA") === "1" && !githubToken();
}

export function dashboardUsername(): string {
  return optionalEnv("DASHBOARD_USERNAME") ?? "wizhardhacker1";
}

export function dashboardPassword(): string | undefined {
  return optionalEnv("DASHBOARD_PASSWORD");
}

export function sessionSecret(): string | undefined {
  return optionalEnv("SESSION_SECRET");
}

export function dataEncryptionKey(): string | undefined {
  return optionalEnv("OVERWATCH_ENCRYPTION_KEY");
}

export function requireEncryptionKey(): string {
  const key = dataEncryptionKey();
  if (!key || key.length < 32) {
    throw new Error(
      "OVERWATCH_ENCRYPTION_KEY is required and must be at least 32 characters. Generate one with: openssl rand -base64 48",
    );
  }
  return key;
}

export function adminBootstrapUser(): string | undefined {
  return optionalEnv("OVERWATCH_ADMIN_USER");
}

export function adminBootstrapPassword(): string | undefined {
  return optionalEnv("OVERWATCH_ADMIN_PASSWORD");
}

export function webhookSecret(): string | undefined {
  return optionalEnv("WEBHOOK_SECRET");
}

export function enrollmentSecret(): string | undefined {
  return optionalEnv("ENROLLMENT_SECRET");
}

export function cacheTtlMs(): number {
  return clampInt(process.env.GITHUB_CACHE_TTL_MS, 15_000, 15 * 60_000, 90_000);
}

export function llmProviderFromEnv(): LlmProviderId {
  const raw = (optionalEnv("LLM_PROVIDER") ?? "xai").toLowerCase();
  if (raw === "openai-compatible" || raw === "openai_compatible") return "openai_compatible";
  if ((PROVIDERS as string[]).includes(raw)) return raw as LlmProviderId;
  return "xai";
}

export function llmModelFromEnv(): string | undefined {
  return optionalEnv("LLM_MODEL");
}

export function llmBaseUrlFromEnv(): string | undefined {
  return optionalEnv("LLM_BASE_URL");
}

export function llmMaxOutputTokens(): number {
  return clampInt(process.env.LLM_MAX_OUTPUT_TOKENS, 32, 2048, 160);
}

export function llmHistoryTurns(): number {
  return clampInt(process.env.LLM_HISTORY_TURNS, 1, 8, 3);
}

export function llmAnswerCacheTtlMs(): number {
  return clampInt(process.env.LLM_ANSWER_CACHE_TTL_MS, 5_000, 10 * 60_000, 90_000);
}

export function defaultAppName(): string {
  return optionalEnv("APP_NAME") ?? "Overwatch";
}

export function defaultAssistantName(): string {
  return optionalEnv("ASSISTANT_NAME") ?? "Overwatch";
}

export function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}
