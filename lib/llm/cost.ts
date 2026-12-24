import { optionalEnv } from "../env";

const DEFAULT_PROMPT_PER_MTOK = 2;
const DEFAULT_COMPLETION_PER_MTOK = 6;

export function tokenPrices(): { promptPerMTok: number; completionPerMTok: number; label: string } {
  const prompt = Number(optionalEnv("LLM_PRICE_PROMPT_PER_MTOK") ?? DEFAULT_PROMPT_PER_MTOK);
  const completion = Number(optionalEnv("LLM_PRICE_COMPLETION_PER_MTOK") ?? DEFAULT_COMPLETION_PER_MTOK);
  return {
    promptPerMTok: Number.isFinite(prompt) ? prompt : DEFAULT_PROMPT_PER_MTOK,
    completionPerMTok: Number.isFinite(completion) ? completion : DEFAULT_COMPLETION_PER_MTOK,
    label: "Estimated from configured $/1M token rates (default grok-4.7 $2 input / $6 output).",
  };
}

export function estimateCostUsd(promptTokens: number, completionTokens: number): number {
  const prices = tokenPrices();
  const usd = (promptTokens * prices.promptPerMTok + completionTokens * prices.completionPerMTok) / 1_000_000;
  return Math.round(usd * 1_000_000) / 1_000_000;
}
