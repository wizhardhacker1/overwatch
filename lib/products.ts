import { fetchLatestRelease } from "./github";
import { loadProducts } from "./registry";
import type { DashboardSnapshot, RepoHealthStatus } from "./types";

export type ProductHealth = {
  id: string;
  name: string;
  repos: string[];
  status: RepoHealthStatus;
  latestRelease: string | null;
  openPrs: number;
  failedRuns: number;
  alerts: number;
};

export async function buildProductHealth(snapshot: DashboardSnapshot): Promise<ProductHealth[]> {
  const products = loadProducts();
  const assigned = new Set<string>();
  const result: ProductHealth[] = [];

  for (const product of products) {
    const repos = snapshot.repos.filter((repo) =>
      product.repos.some((name) => name.toLowerCase() === repo.name.toLowerCase()),
    );
    repos.forEach((repo) => assigned.add(repo.name.toLowerCase()));
    result.push(await summarize(product.id, product.name, repos, snapshot));
  }

  const leftover = snapshot.repos.filter((repo) => !assigned.has(repo.name.toLowerCase()));
  if (leftover.length) {
    result.push(await summarize("ungrouped", "Ungrouped", leftover, snapshot));
  }
  return result;
}

async function summarize(
  id: string,
  name: string,
  repos: DashboardSnapshot["repos"],
  snapshot: DashboardSnapshot,
): Promise<ProductHealth> {
  const names = repos.map((repo) => repo.name);
  const openPrs = snapshot.pulls.filter((pull) => names.includes(pull.repo)).length;
  const failedRuns = snapshot.ci.filter((run) => names.includes(run.repo) && run.conclusion === "failure").length;
  const alerts = snapshot.security.filter((alert) => names.includes(alert.repo)).length;
  const status: RepoHealthStatus = repos.some((repo) => repo.status === "needs_attention")
    ? "needs_attention"
    : repos.some((repo) => repo.status === "at_risk") || alerts > 0
      ? "at_risk"
      : "healthy";
  const latestRelease = repos[0] ? await fetchLatestRelease(repos[0].fullName) : null;
  return { id, name, repos: names, status, latestRelease, openPrs, failedRuns, alerts };
}
