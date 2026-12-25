import { getBranding } from "./branding";
import { fetchGithubSnapshot } from "./github";
import { githubIntegration, botsIntegration, llmUsageIntegration, FUTURE_INTEGRATIONS } from "./integrations/registry";
import { buildProductHealth } from "./products";
import { loadBots } from "./registry";
import { getBotStatus, listEvents, llmUsageTotals } from "./store";
import type { ActivityItem, DashboardSnapshot } from "./types";

export async function getDashboardSnapshot(): Promise<
  DashboardSnapshot & {
    branding: ReturnType<typeof getBranding>;
    products: Awaited<ReturnType<typeof buildProductHealth>>;
    bots: ReturnType<typeof loadBots>;
    usage: ReturnType<typeof llmUsageTotals>;
    futureIntegrations: typeof FUTURE_INTEGRATIONS;
  }
> {
  const snapshot = await fetchGithubSnapshot();
  const stored = listEvents(20).map(
    (row): ActivityItem => ({
      id: String(row.id),
      kind: row.kind === "pending" ? "webhook" : "agent",
      title: String(row.title),
      detail: String(row.detail ?? ""),
      repo: row.repo ? String(row.repo) : null,
      actor: row.actor ? String(row.actor) : null,
      at: String(row.created_at),
      href: null,
    }),
  );
  const bots = loadBots().map((bot) => {
    const status = getBotStatus(bot.id);
    return { ...bot, live: status ?? null };
  });
  return {
    ...snapshot,
    activity: [...stored, ...snapshot.activity].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 30),
    branding: getBranding(),
    products: await buildProductHealth(snapshot),
    bots,
    usage: llmUsageTotals(),
    futureIntegrations: FUTURE_INTEGRATIONS,
  };
}

export async function getUtilization(role: "admin" | "user" = "user") {
  await githubIntegration.fetch();
  const usage = await llmUsageIntegration.fetch();
  const bots = await botsIntegration.fetch();
  const { estimateCostUsd, tokenPrices } = await import("./llm/cost");
  const { llmUsageByUser, llmUsageToday, userDailyTokenBudget } = await import("./store");
  const totals = usage.data.totals;
  const prices = tokenPrices();
  const budget = userDailyTokenBudget();
  const today = llmUsageToday();
  return {
    usage: {
      ...usage.data,
      estimatedCostUsd: estimateCostUsd(totals.promptTokens, totals.completionTokens),
      priceLabel: prices.label,
      todayTokens: today,
      dailyBudget: budget,
      budgetRemaining: budget == null ? null : Math.max(0, budget - today),
      perUser:
        role === "admin"
          ? llmUsageByUser().map((row) => ({
              userId: row.user_id,
              username: row.username,
              promptTokens: Number(row.prompt_tokens),
              completionTokens: Number(row.completion_tokens),
              totalTokens: Number(row.prompt_tokens) + Number(row.completion_tokens),
              requests: Number(row.requests),
              cachedHits: Number(row.cached_hits),
              estimatedCostUsd: estimateCostUsd(Number(row.prompt_tokens), Number(row.completion_tokens)),
              dailyBudget: row.daily_token_budget == null ? null : Number(row.daily_token_budget),
            }))
          : undefined,
    },
    bots: bots.data.bots,
    health: [usage.health, bots.health],
  };
}
