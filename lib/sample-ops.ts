import { card, pipelineHealthFromRuns, releaseReadiness } from "./command-metrics";
import { doraFromInputs } from "./metrics";
import { samplePipelines } from "./sample-pipeline";

export function sampleOps() {
  const dora = doraFromInputs({
    deployments: 8,
    days: 14,
    leadTimes: [6, 9, 12, 18],
    failedDeploys: 1,
    totalDeploys: 8,
    restoreHours: [1.5, 3, 4],
    pulls: [
      { createdAt: "2026-12-20T10:00:00Z", firstCommitAt: "2026-12-20T08:00:00Z", firstReviewAt: "2026-12-20T14:00:00Z", mergedAt: "2026-12-21T09:00:00Z", additions: 40, deletions: 8, reviewers: 1 },
      { createdAt: "2026-12-22T10:00:00Z", firstCommitAt: "2026-12-22T07:00:00Z", firstReviewAt: "2026-12-22T18:00:00Z", mergedAt: "2026-12-23T11:00:00Z", additions: 220, deletions: 30, reviewers: 2 },
    ],
  });
  return {
    source: "sample" as const,
    dora,
    quality: {
      coverage: null as number | null,
      coverageStatus: "not_configured",
      alerts: { critical: 0, high: 2, medium: 3, low: 1 },
      bugsOpen: 7,
      bugRatio: 28,
      prSizes: { xs: 2, s: 5, m: 3, l: 1, xl: 0 },
      reviewCoverage: 80,
    },
    sprint: {
      source: "github_fallback",
      name: "Milestone: Command center v1",
      committed: 8,
      completed: 6,
      progress: 75,
      velocity: [5, 6, 6, 7],
      burndown: [8, 7, 6, 5, 4, 3, 2],
      split: { bug: 2, feature: 5, debt: 1 },
      atRisk: false,
    },
    health: {
      pipelinePassRate: 92,
      probes: [
        { id: "sample-1", name: "docs", url: "https://example.com", status: "up", latencyMs: 120 },
      ],
      incidents: [{ id: "inc-1", title: "legacy-auth deploy failed", openedAt: "2026-12-23T11:00:00Z", restoredAt: "2026-12-23T14:00:00Z" }],
    },
    alerts: [
      { id: "stale-pr", severity: "warn", title: "Stale PR on legacy-auth", href: "/pulls" },
      { id: "fail-pipe", severity: "bad", title: "Failing pipeline on legacy-auth", href: "/ci" },
      { id: "bug-ratio", severity: "warn", title: "Bug ratio 28%", href: "/quality" },
    ],
    command: sampleCommand(dora),
  };
}

function sampleCommand(dora: ReturnType<typeof doraFromInputs>) {
  const pipe = pipelineHealthFromRuns(samplePipelines());
  const readiness = releaseReadiness({
    passRate: pipe.passRate,
    sprintProgress: 75,
    bugRatio: 28,
    changeFailureRate: dora.changeFailureRate,
  });
  return {
    nextMilestone: "2026-12-31T00:00:00Z",
    pipeline: [
      card({ id: "pass", label: "BUILD SUCCESS", value: pipe.passRate, unit: "%", target: 90, higherIsBetter: true, trend: [80, 85, 88, 90, 91, 93, 92], previous: 88 }),
      card({ id: "mean-dur", label: "MEAN DURATION", value: pipe.meanDurationSec, unit: "s", target: 180, higherIsBetter: false, trend: [210, 198, 190, 176, 170, 168, 165], previous: 180 }),
      card({ id: "p90-dur", label: "P90 DURATION", value: pipe.p90DurationSec, unit: "s", target: 240, higherIsBetter: false, trend: [260, 250, 244, 238, 230, 228, 220], previous: 240 }),
      card({ id: "queue", label: "QUEUE WAIT", value: 4.2, unit: "m", target: 5, higherIsBetter: false, trend: [6, 5.5, 5, 4.8, 4.4, 4.3, 4.2], previous: 5.1 }),
      card({ id: "flaky", label: "FLAKY TEST RATE", value: pipe.flakyRate, unit: "%", target: 5, higherIsBetter: false, trend: [8, 7, 6, 6, 5, 4, 4], previous: 6 }),
      card({ id: "mttr-main", label: "MTTR BROKEN MAIN", value: dora.mttrHours, unit: "h", target: 4, higherIsBetter: false, trend: [6, 5, 4.5, 4, 3.5, 3.2, 3], previous: 4.5 }),
      card({ id: "fail-24h", label: "FAILED RUNS 24H", value: pipe.failed24h, unit: "", target: 0, higherIsBetter: false, trend: [2, 1, 1, 0, 1, 1, 1], previous: 2 }),
    ],
    delivery: [
      card({ id: "deploy", label: "DEPLOY FREQUENCY", value: dora.deploymentFrequency, unit: "/day", target: 0.5, higherIsBetter: true, trend: [0.3, 0.4, 0.4, 0.5, 0.5, 0.6, 0.6], previous: 0.4 }),
      card({ id: "lead", label: "LEAD TIME", value: dora.leadTimeHours, unit: "h", target: 24, higherIsBetter: false, trend: [30, 26, 22, 18, 16, 14, 12], previous: 18 }),
      card({ id: "cycle-code", label: "CODING", value: dora.cycle.codingHours, unit: "h", target: 8, higherIsBetter: false, trend: [6, 5, 5, 4, 4, 3, 3], previous: 4 }),
      card({ id: "cycle-pickup", label: "PICKUP", value: dora.cycle.pickupHours, unit: "h", target: 8, higherIsBetter: false, trend: [10, 9, 8, 7, 6, 6, 5], previous: 7 }),
      card({ id: "cycle-review", label: "REVIEW", value: dora.cycle.reviewHours, unit: "h", target: 12, higherIsBetter: false, trend: [16, 14, 13, 12, 11, 10, 9], previous: 12 }),
      card({ id: "cycle-merge", label: "MERGE", value: dora.cycle.mergeHours, unit: "h", target: 24, higherIsBetter: false, trend: [36, 32, 28, 26, 24, 23, 22], previous: 26 }),
      card({ id: "throughput", label: "PR THROUGHPUT", value: 6, unit: "/wk", target: 4, higherIsBetter: true, trend: [3, 4, 4, 5, 5, 6, 6], previous: 4 }),
      card({ id: "cfr", label: "CHANGE FAIL RATE", value: dora.changeFailureRate, unit: "%", target: 15, higherIsBetter: false, trend: [20, 18, 16, 15, 14, 13, 13], previous: 16 }),
    ],
    quality: [
      card({ id: "bug-feature", label: "BUG VS FEATURE", value: 28, unit: "%", target: 25, higherIsBetter: false, trend: [18, 20, 22, 24, 26, 27, 28], previous: 22 }),
      card({ id: "bugs-trend", label: "OPEN BUGS", value: 7, unit: "", target: 5, higherIsBetter: false, trend: [3, 4, 4, 5, 6, 6, 7], previous: 5 }),
      card({ id: "wip", label: "WIP", value: 4, unit: "", target: 6, higherIsBetter: false, trend: [5, 5, 4, 4, 3, 4, 4], previous: 5 }),
      card({ id: "sprint", label: "SPRINT COMPLETION", value: 75, unit: "%", target: 80, higherIsBetter: true, trend: [40, 48, 55, 60, 66, 70, 75], previous: 66 }),
      card({ id: "ready", label: "RELEASE READINESS", value: readiness, unit: "%", target: 80, higherIsBetter: true, trend: [62, 66, 70, 72, 74, 76, readiness], previous: 72 }),
    ],
  };
}
