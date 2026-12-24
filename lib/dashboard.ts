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

export async function getUtilization() {
  await githubIntegration.fetch();
  const usage = await llmUsageIntegration.fetch();
  const bots = await botsIntegration.fetch();
  return { usage: usage.data, bots: bots.data.bots, health: [usage.health, bots.health] };
}
