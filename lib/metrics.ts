export type DoraMetrics = {
  deploymentFrequency: number;
  leadTimeHours: number | null;
  changeFailureRate: number | null;
  mttrHours: number | null;
  cycle: { codingHours: number | null; pickupHours: number | null; reviewHours: number | null; mergeHours: number | null };
};

export type PullTiming = {
  createdAt: string;
  firstCommitAt?: string | null;
  firstReviewAt?: string | null;
  mergedAt?: string | null;
  additions?: number;
  deletions?: number;
  reviewers?: number;
};

export function hoursBetween(start?: string | null, end?: string | null): number | null {
  if (!start || !end) return null;
  const ms = Date.parse(end) - Date.parse(start);
  if (!Number.isFinite(ms) || ms < 0) return null;
  return Math.round((ms / 3_600_000) * 10) / 10;
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? null;
}

export function cycleBreakdown(pulls: PullTiming[]) {
  const coding = pulls.map((pull) => hoursBetween(pull.firstCommitAt ?? pull.createdAt, pull.createdAt)).filter((n): n is number => n != null);
  const pickup = pulls.map((pull) => hoursBetween(pull.createdAt, pull.firstReviewAt)).filter((n): n is number => n != null);
  const review = pulls.map((pull) => hoursBetween(pull.firstReviewAt, pull.mergedAt)).filter((n): n is number => n != null);
  const merge = pulls.map((pull) => hoursBetween(pull.createdAt, pull.mergedAt)).filter((n): n is number => n != null);
  return {
    codingHours: median(coding),
    pickupHours: median(pickup),
    reviewHours: median(review),
    mergeHours: median(merge),
  };
}

export function doraFromInputs(input: {
  deployments: number;
  days: number;
  leadTimes: number[];
  failedDeploys: number;
  totalDeploys: number;
  restoreHours: number[];
  pulls: PullTiming[];
}): DoraMetrics {
  return {
    deploymentFrequency: input.days > 0 ? Math.round((input.deployments / input.days) * 10) / 10 : 0,
    leadTimeHours: median(input.leadTimes),
    changeFailureRate: input.totalDeploys ? Math.round((input.failedDeploys / input.totalDeploys) * 100) : null,
    mttrHours: median(input.restoreHours),
    cycle: cycleBreakdown(input.pulls),
  };
}

export function bugRatio(bugs: number, total: number): number | null {
  if (!total) return null;
  return Math.round((bugs / total) * 100);
}

export function prSizeBucket(additions: number, deletions: number): "xs" | "s" | "m" | "l" | "xl" {
  const size = additions + deletions;
  if (size < 10) return "xs";
  if (size < 50) return "s";
  if (size < 200) return "m";
  if (size < 500) return "l";
  return "xl";
}

export function reviewCoverage(pulls: Array<{ reviewers?: number }>): number | null {
  if (!pulls.length) return null;
  return Math.round((pulls.filter((pull) => (pull.reviewers ?? 0) > 0).length / pulls.length) * 100);
}

export function sprintProgress(committed: number, completed: number): number {
  if (committed <= 0) return 0;
  return Math.round((completed / committed) * 100);
}

export function burndown(points: number[], days: number): number[] {
  if (days <= 0) return [];
  const start = points[0] ?? 0;
  return Array.from({ length: days }, (_, index) => Math.max(0, Math.round(start * (1 - index / Math.max(1, days - 1)))));
}
