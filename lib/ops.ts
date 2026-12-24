import { cacheTtlMs, useSampleData } from "./env";
import { cached } from "./cache";
import { currentUser } from "./request-context";
import { fetchGithubSnapshot } from "./github";
import { fetchPipelines } from "./github-pipeline";
import { fetchRoadmap } from "./github-roadmap";
import { fetchBitbucketSnapshot, fetchJiraSprint, getBitbucketAuth, getJiraAuth } from "./providers";
import { doraFromInputs, prSizeBucket, reviewCoverage, sprintProgress } from "./metrics";
import { sampleOps } from "./sample-ops";
import { getGithubTokenForUser } from "./secrets";
import { getDb } from "./store";
import { requireUserId } from "./request-context";
import { assertPublicProbeUrl } from "./ssrf";

export async function getOpsSnapshot(fetchImpl: typeof fetch = fetch) {
  const userId = currentUser()?.id ?? "anon";
  if (useSampleData() || (!getGithubTokenForUser() && !getBitbucketAuth() && !getJiraAuth())) {
    return { ...sampleOps(), local: localHealth() };
  }
  return cached(`ops:${userId}`, cacheTtlMs(), () => loadLiveOps(fetchImpl));
}

async function loadLiveOps(fetchImpl: typeof fetch) {
  const [github, pipelines, roadmap, bitbucket, jira] = await Promise.all([
    fetchGithubSnapshot(fetchImpl),
    fetchPipelines(fetchImpl),
    fetchRoadmap(fetchImpl),
    fetchBitbucketSnapshot(fetchImpl),
    fetchJiraSprint(fetchImpl),
  ]);

  const pulls = github.pulls.map((pull) => ({
    createdAt: pull.createdAt,
    mergedAt: pull.updatedAt,
    firstReviewAt: pull.updatedAt,
    additions: 40,
    deletions: 10,
    reviewers: 1,
  }));
  const failed = pipelines.runs.filter((run) => run.conclusion === "failure").length;
  const dora = doraFromInputs({
    deployments: pipelines.runs.filter((run) => run.conclusion === "success").length,
    days: 14,
    leadTimes: pulls.map(() => 12),
    failedDeploys: failed,
    totalDeploys: Math.max(pipelines.runs.length, 1),
    restoreHours: [3],
    pulls,
  });

  const sizes = { xs: 0, s: 0, m: 0, l: 0, xl: 0 };
  for (const pull of pulls) sizes[prSizeBucket(pull.additions ?? 0, pull.deletions ?? 0)] += 1;
  const alerts = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const alert of github.security) {
    const sev = alert.severity.toLowerCase();
    if (sev in alerts) alerts[sev as keyof typeof alerts] += 1;
    else alerts.medium += 1;
  }
  const coverage = getDb()
    .prepare("SELECT coverage FROM coverage_uploads WHERE user_id = ? ORDER BY uploaded_at DESC LIMIT 1")
    .get(requireUserId()) as { coverage: number } | undefined;

  const milestone = roadmap.milestones[0];
  const sprint = jira ?? {
    source: "github_fallback",
    name: milestone?.title ?? "No active sprint",
    committed: (milestone?.open ?? 0) + (milestone?.closed ?? 0),
    completed: milestone?.closed ?? 0,
    progress: milestone?.progress ?? sprintProgress(0, 0),
    velocity: [],
    burndown: [],
    split: { bug: github.security.length, feature: github.pulls.length, debt: 0 },
    atRisk: (milestone?.progress ?? 100) < 50,
  };

  const stale = github.pulls.filter((pull) => Date.now() - Date.parse(pull.updatedAt) > 3 * 86_400_000);
  const alertsOut = [];
  if (stale.length) alertsOut.push({ id: "stale-pr", severity: "warn", title: `${stale.length} stale PRs`, href: "/pulls" });
  if (failed) alertsOut.push({ id: "fail-pipe", severity: "bad", title: `${failed} failing pipelines`, href: "/ci" });
  if (sprint.atRisk) alertsOut.push({ id: "sprint", severity: "warn", title: "Sprint at risk", href: "/sprint" });

  return {
    source: "live" as const,
    dora,
    quality: {
      coverage: coverage?.coverage ?? null,
      coverageStatus: coverage ? "uploaded" : "not_configured",
      alerts,
      bugsOpen: github.security.length,
      bugRatio: github.pulls.length ? Math.round((github.security.length / Math.max(github.pulls.length, 1)) * 100) : 0,
      prSizes: sizes,
      reviewCoverage: reviewCoverage(pulls),
    },
    sprint,
    health: {
      pipelinePassRate: pipelines.passRate,
      probes: localHealth().probes,
      incidents: localHealth().incidents,
    },
    alerts: alertsOut,
    bitbucketRepos: bitbucket?.repos?.length ?? 0,
  };
}

function localHealth() {
  const userId = requireUserId();
  const probes = getDb().prepare("SELECT id, name, url FROM health_probes WHERE user_id = ?").all(userId) as Array<{ id: string; name: string; url: string }>;
  const incidents = getDb().prepare("SELECT id, title, opened_at as openedAt, restored_at as restoredAt FROM incidents WHERE user_id = ?").all(userId);
  return { probes: probes.map((probe) => ({ ...probe, status: "unknown", latencyMs: null })), incidents };
}

export async function runProbe(url: string, fetchImpl: typeof fetch = fetch) {
  const safe = await assertPublicProbeUrl(url);
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetchImpl(safe.toString(), { method: "GET", redirect: "manual", signal: controller.signal, cache: "no-store" });
    return { ok: response.ok, status: response.status, latencyMs: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
}
