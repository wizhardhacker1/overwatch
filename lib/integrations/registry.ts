import { fetchGithubSnapshot, getLastRateLimit } from "../github";
import { llmUsageByDay, llmUsageTotals, botUsageByDay, botUsageTotals } from "../store";
import { chatEnabled, getLlmSettings } from "../llm/settings";
import { loadBots } from "../registry";
import type { FutureIntegrationSlot, Integration, IntegrationHealth } from "./types";
import type { DashboardSnapshot } from "../types";

function health(id: string, ok: boolean, status: IntegrationHealth["status"], detail: string): IntegrationHealth {
  return { id, ok, status, detail, checkedAt: new Date().toISOString() };
}

export const githubIntegration: Integration<DashboardSnapshot> = {
  id: "github",
  title: "GitHub",
  description: "Repos, pull requests, Actions, and security alerts",
  requiredEnv: ["GITHUB_TOKEN"],
  optionalEnv: ["GITHUB_OWNER", "GITHUB_CACHE_TTL_MS"],
  isConfigured: () => Boolean(process.env.GITHUB_TOKEN) || process.env.OVERWATCH_SAMPLE_DATA === "1" || !process.env.GITHUB_TOKEN,
  health: async () => {
    const snap = await fetchGithubSnapshot();
    return health("github", true, snap.source === "live" ? "ok" : "degraded", snap.source === "live" ? "live" : "sample data");
  },
  fetch: async () => {
    const data = await fetchGithubSnapshot();
    return { id: "github", health: await githubIntegration.health(), data };
  },
};

export const botsIntegration: Integration<{ bots: ReturnType<typeof loadBots> }> = {
  id: "bots",
  title: "Bots and webhooks",
  description: "Registered bots, signed events, and reported usage",
  requiredEnv: [],
  optionalEnv: ["ENROLLMENT_SECRET", "WEBHOOK_SECRET"],
  isConfigured: () => true,
  health: async () => health("bots", true, "ok", `${loadBots().length} bots registered`),
  fetch: async () => ({ id: "bots", health: await botsIntegration.health(), data: { bots: loadBots() } }),
};

export const llmUsageIntegration: Integration<{
  totals: ReturnType<typeof llmUsageTotals>;
  daily: ReturnType<typeof llmUsageByDay>;
  botDaily: ReturnType<typeof botUsageByDay>;
  botTotals: ReturnType<typeof botUsageTotals>;
  githubRateLimit: ReturnType<typeof getLastRateLimit>;
  officialBilling: null;
  billingLabel: string;
}> = {
  id: "llm-usage",
  title: "LLM and bot usage",
  description: "Dashboard token usage, bot-reported usage, GitHub rate limit",
  requiredEnv: [],
  optionalEnv: ["LLM_USAGE_API"],
  isConfigured: () => true,
  health: async () => health("llm-usage", true, chatEnabled() ? "ok" : "disabled", chatEnabled() ? getLlmSettings().provider : "chat disabled"),
  fetch: async () => ({
    id: "llm-usage",
    health: await llmUsageIntegration.health(),
    data: {
      totals: llmUsageTotals(),
      daily: llmUsageByDay(),
      botDaily: botUsageByDay(),
      botTotals: botUsageTotals(),
      githubRateLimit: getLastRateLimit(),
      officialBilling: null,
      billingLabel: process.env.LLM_USAGE_API === "1" ? "Official usage API requested but not available for the active provider; showing reported data." : "Reported data from this dashboard and signed bot webhooks. Official billing is not fetched.",
    },
  }),
};

export const INTEGRATIONS: Integration[] = [githubIntegration, botsIntegration, llmUsageIntegration];

export const FUTURE_INTEGRATIONS: FutureIntegrationSlot[] = [
  { id: "deployments", title: "Deployments and uptime", description: "Host health, deploys, and incident status", status: "planned" },
  { id: "payments", title: "Payments and revenue", description: "Billing events and revenue snapshots", status: "planned" },
  { id: "support", title: "Support tickets", description: "Inbox volume and SLA risk", status: "planned" },
];
