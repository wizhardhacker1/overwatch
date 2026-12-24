import { doraFromInputs } from "./metrics";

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
  };
}
