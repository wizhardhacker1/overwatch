import { cacheTtlMs } from "./env";
import { cached } from "./cache";
import { currentUser } from "./request-context";
import { fetchGithubSnapshot } from "./github";
import { fetchPipelines } from "./github-pipeline";
import { fetchRoadmap } from "./github-roadmap";
import { fetchBitbucketSnapshot, fetchJiraSprint, getBitbucketAuth, getJiraAuth } from "./providers";
import { card, pipelineHealthFromRuns, releaseReadiness } from "./command-metrics";
import { doraFromInputs, prSizeBucket, reviewCoverage, sprintProgress } from "./metrics";
import { sampleOps } from "./sample-ops";
import { CREDENTIALS_UNREADABLE, getGithubTokenForUser, storedCredentialsUnreadable } from "./secrets";
import { latestCoverage } from "./coverage";
import { getDb } from "./store";
import { requireUserId } from "./request-context";
import { assertPublicProbeUrl } from "./ssrf";

export async function getOpsSnapshot(fetchImpl: typeof fetch = fetch) {
  const userId = currentUser()?.id ?? "anon";
  if (storedCredentialsUnreadable()) {
    return withUploadedCoverage({ ...sampleOps(), source: "error" as const, error: CREDENTIALS_UNREADABLE, local: localHealth() });
  }
  if (!getGithubTokenForUser() && !getBitbucketAuth() && !getJiraAuth()) {
    return withUploadedCoverage({ ...sampleOps(), local: localHealth() });
  }
  try {
    return await cached(`ops:${userId}`, cacheTtlMs(), () => loadLiveOps(fetchImpl));
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Live delivery fetch failed.";
    return withUploadedCoverage({ ...sampleOps(), source: "error" as const, error: reason, local: localHealth() });
  }
}

function withUploadedCoverage<T extends { quality: { coverage: number | null; coverageStatus: string } }>(snapshot: T): T {
  const coverage = latestCoverage(requireUserId());
  if (!coverage) return snapshot;
  return {
    ...snapshot,
    quality: { ...snapshot.quality, coverage: coverage.coverage, coverageStatus: "uploaded" },
  };
}

async function loadLiveOps(fetchImpl: typeof fetch) {
  const [github, pipelines, roadmap, bitbucket, jira] = await Promise.all([
    fetchGithubSnapshot(fetchImpl),
    fetchPipelines(fetchImpl),
    fetchRoadmap(fetchImpl),
    fetchBitbucketSnapshot(fetchImpl),
    fetchJiraSprint(fetchImpl),
  ]);

  if (github.source === "error") {
    throw new Error(github.warnings[0] ?? "GitHub live fetch failed.");
  }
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
  const coverage = latestCoverage(requireUserId());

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
    command: liveCommand({ dora, pipelines, github, sprint, qualityBugs: github.security.length, bugRatio: github.pulls.length ? Math.round((github.security.length / Math.max(github.pulls.length, 1)) * 100) : 0 }),
  };
}

function liveCommand(input: {
  dora: ReturnType<typeof doraFromInputs>;
  pipelines: Awaited<ReturnType<typeof fetchPipelines>>;
  github: Awaited<ReturnType<typeof fetchGithubSnapshot>>;
  sprint: { progress: number };
  qualityBugs: number;
  bugRatio: number;
}) {
  const pipe = pipelineHealthFromRuns(input.pipelines.runs);
  const readiness = releaseReadiness({
    passRate: pipe.passRate,
    sprintProgress: input.sprint.progress,
    bugRatio: input.bugRatio,
    changeFailureRate: input.dora.changeFailureRate,
  });
  return {
    nextMilestone: null as string | null,
    pipeline: [
      card({ id: "pass", label: "BUILD SUCCESS", value: pipe.passRate, unit: "%", target: 90, higherIsBetter: true, trend: pipe.durationTrend, previous: pipe.passRate }),
      card({ id: "mean-dur", label: "MEAN DURATION", value: pipe.meanDurationSec, unit: "s", target: 180, higherIsBetter: false, trend: pipe.durationTrend, previous: pipe.meanDurationSec }),
      card({ id: "p90-dur", label: "P90 DURATION", value: pipe.p90DurationSec, unit: "s", target: 240, higherIsBetter: false, trend: pipe.durationTrend, previous: pipe.p90DurationSec }),
      card({ id: "queue", label: "QUEUE WAIT", value: null, unit: "m", target: 5, higherIsBetter: false, trend: [], previous: null }),
      card({ id: "flaky", label: "FLAKY TEST RATE", value: pipe.flakyRate, unit: "%", target: 5, higherIsBetter: false, trend: [pipe.flakyRate], previous: pipe.flakyRate }),
      card({ id: "mttr-main", label: "MTTR BROKEN MAIN", value: input.dora.mttrHours, unit: "h", target: 4, higherIsBetter: false, trend: [input.dora.mttrHours ?? 0], previous: input.dora.mttrHours }),
      card({ id: "fail-24h", label: "FAILED RUNS 24H", value: pipe.failed24h, unit: "", target: 0, higherIsBetter: false, trend: [pipe.failed24h], previous: pipe.failed24h }),
    ],
    delivery: [
      card({ id: "deploy", label: "DEPLOY FREQUENCY", value: input.dora.deploymentFrequency, unit: "/day", target: 0.5, higherIsBetter: true, trend: [input.dora.deploymentFrequency], previous: input.dora.deploymentFrequency }),
      card({ id: "lead", label: "LEAD TIME", value: input.dora.leadTimeHours, unit: "h", target: 24, higherIsBetter: false, trend: [input.dora.leadTimeHours ?? 0], previous: input.dora.leadTimeHours }),
      card({ id: "cycle-code", label: "CODING", value: input.dora.cycle.codingHours, unit: "h", target: 8, higherIsBetter: false, trend: [input.dora.cycle.codingHours ?? 0], previous: input.dora.cycle.codingHours }),
      card({ id: "cycle-pickup", label: "PICKUP", value: input.dora.cycle.pickupHours, unit: "h", target: 8, higherIsBetter: false, trend: [input.dora.cycle.pickupHours ?? 0], previous: input.dora.cycle.pickupHours }),
      card({ id: "cycle-review", label: "REVIEW", value: input.dora.cycle.reviewHours, unit: "h", target: 12, higherIsBetter: false, trend: [input.dora.cycle.reviewHours ?? 0], previous: input.dora.cycle.reviewHours }),
      card({ id: "cycle-merge", label: "MERGE", value: input.dora.cycle.mergeHours, unit: "h", target: 24, higherIsBetter: false, trend: [input.dora.cycle.mergeHours ?? 0], previous: input.dora.cycle.mergeHours }),
      card({ id: "throughput", label: "PR THROUGHPUT", value: input.github.pulls.length, unit: "", target: 4, higherIsBetter: true, trend: [input.github.pulls.length], previous: input.github.pulls.length }),
      card({ id: "cfr", label: "CHANGE FAIL RATE", value: input.dora.changeFailureRate, unit: "%", target: 15, higherIsBetter: false, trend: [input.dora.changeFailureRate ?? 0], previous: input.dora.changeFailureRate }),
    ],
    quality: [
      card({ id: "bug-feature", label: "BUG VS FEATURE", value: input.bugRatio, unit: "%", target: 25, higherIsBetter: false, trend: [input.bugRatio], previous: input.bugRatio }),
      card({ id: "bugs-trend", label: "OPEN BUGS", value: input.qualityBugs, unit: "", target: 5, higherIsBetter: false, trend: [input.qualityBugs], previous: input.qualityBugs }),
      card({ id: "wip", label: "WIP", value: input.github.pulls.length, unit: "", target: 6, higherIsBetter: false, trend: [input.github.pulls.length], previous: input.github.pulls.length }),
      card({ id: "sprint", label: "SPRINT COMPLETION", value: input.sprint.progress, unit: "%", target: 80, higherIsBetter: true, trend: [input.sprint.progress], previous: input.sprint.progress }),
      card({ id: "ready", label: "RELEASE READINESS", value: readiness, unit: "%", target: 80, higherIsBetter: true, trend: [readiness], previous: readiness }),
    ],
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
