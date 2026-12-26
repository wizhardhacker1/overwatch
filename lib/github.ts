import { cacheTtlMs, githubOwner } from "./env";
import { currentUser } from "./request-context";
import { CREDENTIALS_UNREADABLE, getGithubLoginForUser, getGithubTokenForUser, storedCredentialsUnreadable } from "./secrets";
import { cacheDeleteMatching, cacheGet, cached } from "./cache";
import { clearGithubEtags, githubJson } from "./github-http";
import { mapPool } from "./pool";
import {
  buildActivity,
  buildAgentActivity,
  ciPassRate,
  healthReasonsFor,
  healthStatus,
  isOpenPull,
  mapCodeScanningAlert,
  mapDependabotAlert,
  mapPull,
  mapRepo,
  mapRun,
  sparkFromDates,
  type GhAlert,
  type GhPull,
  type GhRepo,
  type GhRun,
} from "./mapping";
import { sampleSnapshot } from "./sample";
import type { AlertItem, CiRun, DashboardSnapshot, IssueItem, PullItem, RepoHealth } from "./types";

export type { GithubRateLimit } from "./github-http";
export { getLastRateLimit } from "./github-http";

type FetchLike = typeof fetch;

async function ghFetch(pathname: string, fetchImpl: FetchLike = fetch): Promise<{ ok: boolean; status: number; json: unknown }> {
  return githubJson(pathname, fetchImpl);
}

async function ghPages<T>(pathname: string, fetchImpl: FetchLike, maxPages = 3): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const join = pathname.includes("?") ? "&" : "?";
    const result = await ghFetch(`${pathname}${join}per_page=100&page=${page}`, fetchImpl);
    if (result.status === 401 || result.status === 403) {
      throw new Error(result.status === 401 ? "GitHub rejected the saved token (401)." : "GitHub refused this token (403). Check scopes and rate limits.");
    }
    if (!result.ok || !Array.isArray(result.json)) break;
    items.push(...(result.json as T[]));
    if ((result.json as T[]).length < 100) break;
  }
  return items;
}

export function githubErrorSnapshot(reason: string): DashboardSnapshot {
  const sample = sampleSnapshot(getGithubLoginForUser() ?? githubOwner());
  return {
    ...sample,
    source: "error",
    repos: [],
    pulls: [],
    issues: [],
    ci: [],
    security: [],
    activity: [],
    warnings: [reason],
    bot: { ...sample.bot, subtitle: reason },
  };
}

export async function fetchGithubSnapshot(fetchImpl: FetchLike = fetch): Promise<DashboardSnapshot> {
  const userId = currentUser()?.id ?? "anon";
  if (storedCredentialsUnreadable()) return githubErrorSnapshot(CREDENTIALS_UNREADABLE);
  if (!getGithubTokenForUser()) return sampleSnapshot(getGithubLoginForUser() ?? githubOwner());
  try {
    const key = `github:${userId}`;
    const hit = cacheGet<DashboardSnapshot>(key);
    if (hit) return { ...hit, cached: true, syncedAt: hit.syncedAt ?? hit.fetchedAt };
    const live = await cached(key, cacheTtlMs(), () => loadLiveSnapshot(fetchImpl));
    return { ...live, cached: false };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "GitHub live fetch failed.";
    return githubErrorSnapshot(reason);
  }
}

async function loadLiveSnapshot(fetchImpl: FetchLike): Promise<DashboardSnapshot> {
  const owner = getGithubLoginForUser() ?? githubOwner();
  const warnings: string[] = [];
  const reposRaw = await ghPages<GhRepo>("/user/repos?affiliation=owner,collaborator,organization_member&sort=pushed", fetchImpl, 4);
  const owned = reposRaw.filter((repo) => (repo.full_name ?? "").toLowerCase().startsWith(`${owner.toLowerCase()}/`) || true);
  const recent = [...owned].sort((a, b) => Date.parse(b.pushed_at ?? "0") - Date.parse(a.pushed_at ?? "0")).slice(0, 20);

  const pulls: PullItem[] = [];
  const issues: IssueItem[] = [];
  const runs: CiRun[] = [];
  const alerts: AlertItem[] = [];
  const repoCards: RepoHealth[] = [];

  const recentDetails = await mapPool(recent, 6, async (repo) => {
    const name = repo.name ?? "unknown";
    const full = repo.full_name ?? `${owner}/${name}`;
    const branch = repo.default_branch || "main";
    const [prRes, runRes, depRes, scanRes, issueRes] = await Promise.all([
      ghFetch(`/repos/${full}/pulls?state=open&per_page=20`, fetchImpl),
      ghFetch(`/repos/${full}/actions/runs?branch=${encodeURIComponent(branch)}&per_page=10`, fetchImpl),
      ghFetch(`/repos/${full}/dependabot/alerts?state=open&per_page=20`, fetchImpl),
      ghFetch(`/repos/${full}/code-scanning/alerts?state=open&per_page=20`, fetchImpl),
      ghFetch(`/repos/${full}/issues?state=open&per_page=20`, fetchImpl),
    ]);
    return { repo, name, full, branch, prRes, runRes, depRes, scanRes, issueRes };
  });

  for (const detail of recentDetails) {
    const { repo, name, full, branch, prRes, runRes, depRes, scanRes, issueRes } = detail;

    const repoPulls =
      prRes.ok && Array.isArray(prRes.json)
        ? (prRes.json as GhPull[]).filter((item) => isOpenPull(item)).map((item) => mapPull(item, name))
        : [];
    if (!prRes.ok && prRes.status !== 404) warnings.push(`PRs unavailable for ${name} (${prRes.status})`);
    pulls.push(...repoPulls);

    const repoIssues =
      issueRes.ok && Array.isArray(issueRes.json)
        ? (issueRes.json as Array<{ id?: number; number?: number; title?: string; html_url?: string; created_at?: string; pull_request?: unknown; state?: string }>)
            .filter((item) => !item.pull_request && item.state !== "closed")
            .map((item) => ({
              id: Number(item.id ?? item.number ?? 0),
              number: Number(item.number ?? 0),
              title: String(item.title ?? "Issue").slice(0, 120),
              repo: name,
              htmlUrl: String(item.html_url ?? ""),
              createdAt: item.created_at ?? new Date().toISOString(),
            }))
        : [];
    issues.push(...repoIssues);

    const repoRuns =
      runRes.ok && runRes.json && typeof runRes.json === "object" && Array.isArray((runRes.json as { workflow_runs?: GhRun[] }).workflow_runs)
        ? ((runRes.json as { workflow_runs: GhRun[] }).workflow_runs ?? []).map((item) => mapRun(item, name))
        : [];
    if (!runRes.ok && runRes.status !== 404) warnings.push(`Actions unavailable for ${name} (${runRes.status})`);
    runs.push(...repoRuns);

    const repoAlerts: AlertItem[] = [];
    if (depRes.ok && Array.isArray(depRes.json)) {
      repoAlerts.push(...(depRes.json as GhAlert[]).filter((item) => !item.state || item.state === "open").map((item) => mapDependabotAlert(item, name)));
    } else if (depRes.status === 403 || depRes.status === 404) {
      warnings.push(`Dependabot alerts unavailable for ${name}`);
    }
    if (scanRes.ok && Array.isArray(scanRes.json)) {
      repoAlerts.push(...(scanRes.json as GhAlert[]).filter((item) => !item.state || item.state === "open").map((item) => mapCodeScanningAlert(item, name)));
    }
    alerts.push(...repoAlerts);

    const defaultRuns = repoRuns
      .filter((item) => !item.headBranch || item.headBranch === branch)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    const latestCompleted = defaultRuns.find((item) => item.conclusion);
    const latestFailed = latestCompleted?.conclusion === "failure";
    const staleBefore = Date.now() - 7 * 24 * 60 * 60_000;
    const stalePrs = repoPulls.filter((item) => Date.parse(item.updatedAt) < staleBefore).length;
    const failedRuns = latestFailed ? 1 : 0;
    const healthInput = {
      openPrs: repoPulls.length,
      failedRuns,
      alerts: repoAlerts.length,
      openIssues: repoIssues.length,
      stalePrs,
      latestFailed,
      latestRunName: latestCompleted?.name ?? null,
      prNumbers: repoPulls.map((item) => item.number),
    };
    const reasons = healthReasonsFor(healthInput);
    repoCards.push(
      mapRepo(repo, {
        openPrs: repoPulls.length,
        openIssues: repoIssues.length,
        failedRuns,
        alerts: repoAlerts.length,
        status: healthStatus(healthInput),
        healthReasons: reasons,
        links: [
          { label: name, href: `https://github.com/${full}` },
          ...repoPulls.slice(0, 4).map((item) => ({ label: `PR #${item.number}`, href: item.htmlUrl })),
          ...repoIssues.slice(0, 4).map((item) => ({ label: `Issue #${item.number}`, href: item.htmlUrl })),
          ...(latestCompleted?.htmlUrl ? [{ label: "Latest CI run", href: latestCompleted.htmlUrl }] : []),
        ],
        activity7d: sparkFromDates([...repoPulls.map((item) => item.updatedAt), ...repoRuns.map((item) => item.createdAt)]),
      }),
    );
  }

  const remainingRepos = owned.filter((repo) => !recent.some((item) => item.full_name === repo.full_name));
  for (const repo of remainingRepos) {
    repoCards.push(mapRepo(repo));
  }

  const passRate = ciPassRate(runs);
  const activity = buildActivity({ pulls, runs, alerts });
  const agents = buildAgentActivity(pulls, runs);
  const botTasks = agents.reduce((sum, agent) => sum + agent.prs, 0);

  const syncedAt = new Date().toISOString();
  return {
    source: "live",
    fetchedAt: syncedAt,
    syncedAt,
    cached: false,
    owner,
    bot: {
      name: agents[0]?.actor ?? "bots",
      status: botTasks > 0 ? "online" : "idle",
      tasksRunning: botTasks,
      subtitle: "Live GitHub activity",
    },
    stats: {
      repoCount: repoCards.length,
      openPrs: pulls.length,
      ciPassRate: passRate,
      securityAlerts: alerts.length,
      sparkRepos: sparkFromDates(repoCards.map((repo) => repo.pushedAt)),
      sparkPrs: sparkFromDates(pulls.map((pull) => pull.createdAt)),
      sparkCi: sparkFromDates(runs.map((run) => run.createdAt)),
      sparkAlerts: sparkFromDates(alerts.map((alert) => alert.createdAt)),
    },
    repos: repoCards,
    pulls,
    issues,
    ci: runs.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    security: alerts,
    activity,
    agents,
    warnings: [...new Set(warnings)].slice(0, 8),
  };
}

export function clearUserGithubCache(userId: string) {
  cacheDeleteMatching(userId);
  clearGithubEtags(userId);
}

export async function fetchLatestRelease(fullName: string, fetchImpl: FetchLike = fetch): Promise<string | null> {
  if (!getGithubTokenForUser()) return "v0.0.0-sample";
  if (!/^[\w.-]+\/[\w.-]+$/.test(fullName)) return null;
  const userId = currentUser()?.id ?? "anon";
  return cached(`release:${userId}:${fullName}`, cacheTtlMs(), () => loadLatestRelease(fullName, fetchImpl));
}

async function loadLatestRelease(fullName: string, fetchImpl: FetchLike): Promise<string | null> {
  const result = await ghFetch(`/repos/${fullName}/releases/latest`, fetchImpl);
  if (result.ok && result.json && typeof result.json === "object") {
    const tag = (result.json as { tag_name?: string }).tag_name;
    return tag ?? null;
  }
  const tags = await ghFetch(`/repos/${fullName}/tags?per_page=1`, fetchImpl);
  if (tags.ok && Array.isArray(tags.json) && tags.json[0] && typeof tags.json[0] === "object") {
    return (tags.json[0] as { name?: string }).name ?? null;
  }
  return null;
}
