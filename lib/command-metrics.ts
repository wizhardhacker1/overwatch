import { median } from "./metrics";

export type MetricCard = {
  id: string;
  label: string;
  value: number | null;
  unit: string;
  target: number;
  higherIsBetter: boolean;
  trend: number[];
  previous: number | null;
  delta: number | null;
  tone: "green" | "amber" | "red" | "cyan" | "blue" | "violet" | "magenta" | "white";
};

export function percentile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index] ?? null;
}

export function delta(current: number | null, previous: number | null): number | null {
  if (current == null || previous == null) return null;
  return Math.round((current - previous) * 10) / 10;
}

export function toneForMetric(value: number | null, target: number, higherIsBetter: boolean): MetricCard["tone"] {
  if (value == null) return "white";
  if (higherIsBetter) {
    if (value >= target) return "green";
    if (value >= target * 0.85) return "amber";
    return "red";
  }
  if (value <= target) return "green";
  if (value <= target * 1.25) return "amber";
  return "red";
}

export function card(input: Omit<MetricCard, "delta" | "tone">): MetricCard {
  return {
    ...input,
    delta: delta(input.value, input.previous),
    tone: toneForMetric(input.value, input.target, input.higherIsBetter),
  };
}

export function mean(values: number[]): number | null {
  if (!values.length) return null;
  return Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10;
}

export function pipelineHealthFromRuns(
  runs: Array<{ conclusion: string | null; durationMs: number | null; createdAt: string; repo: string; status: string }>,
  now = Date.now(),
) {
  const completed = runs.filter((run) => run.conclusion);
  const durations = completed.map((run) => (run.durationMs ?? 0) / 1000).filter((value) => value > 0);
  const failed24h = runs.filter((run) => run.conclusion === "failure" && now - Date.parse(run.createdAt) <= 86_400_000).length;
  const byRepo = new Map<string, Set<string>>();
  for (const run of completed) {
    const set = byRepo.get(run.repo) ?? new Set<string>();
    set.add(run.conclusion ?? "");
    byRepo.set(run.repo, set);
  }
  const flakyRepos = [...byRepo.values()].filter((set) => set.has("success") && set.has("failure")).length;
  const flakyRate = byRepo.size ? Math.round((flakyRepos / byRepo.size) * 100) : 0;
  const pass = completed.length ? Math.round((completed.filter((run) => run.conclusion === "success").length / completed.length) * 100) : null;
  return {
    passRate: pass,
    meanDurationSec: mean(durations),
    p90DurationSec: percentile(durations, 90),
    failed24h,
    flakyRate,
    durationTrend: durations.slice(0, 8).reverse(),
  };
}

export function releaseReadiness(input: { passRate: number | null; sprintProgress: number; bugRatio: number; changeFailureRate: number | null }): number {
  const pipeline = input.passRate ?? 0;
  const sprint = input.sprintProgress;
  const quality = Math.max(0, 100 - input.bugRatio);
  const stability = input.changeFailureRate == null ? 70 : Math.max(0, 100 - input.changeFailureRate);
  return Math.round(pipeline * 0.35 + sprint * 0.25 + quality * 0.2 + stability * 0.2);
}

export { median };
