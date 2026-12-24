import { sanitizeText, truncateTitle } from "./safe";

export type StageStatus = "queued" | "running" | "passed" | "failed" | "skipped";

export type PipelineStage = {
  id: string;
  name: string;
  status: StageStatus;
  elapsedMs: number | null;
  typicalMs: number | null;
  progress: number | null;
  jobId: number | null;
  stepNumber: number | null;
  logsUrl: string | null;
};

export type PipelineRun = {
  id: number;
  repo: string;
  product: string | null;
  name: string;
  status: string;
  conclusion: string | null;
  htmlUrl: string;
  createdAt: string;
  updatedAt: string;
  durationMs: number | null;
  stages: PipelineStage[];
  failingJob: string | null;
  failingStep: string | null;
};

export type GhJob = {
  id?: number;
  name?: string;
  status?: string;
  conclusion?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  html_url?: string;
  steps?: Array<{
    name?: string;
    status?: string;
    conclusion?: string | null;
    number?: number;
    started_at?: string | null;
    completed_at?: string | null;
  }>;
};

const STAGE_PATTERNS: Array<{ id: string; name: string; match: RegExp }> = [
  { id: "checkout", name: "Checkout", match: /checkout|clone/i },
  { id: "install", name: "Install", match: /install|setup|npm ci|dependencies/i },
  { id: "test", name: "Test", match: /test|vitest|jest|pytest/i },
  { id: "scan", name: "Scan", match: /scan|audit|semgrep|trivy|osv|lint/i },
  { id: "build", name: "Build image", match: /build|docker|image|compile/i },
  { id: "publish", name: "Publish", match: /publish|push|deploy|release/i },
];

export function mapStepStatus(status?: string, conclusion?: string | null): StageStatus {
  if (conclusion === "success") return "passed";
  if (conclusion === "failure" || conclusion === "timed_out" || conclusion === "startup_failure") return "failed";
  if (conclusion === "skipped" || conclusion === "cancelled" || conclusion === "neutral") return "skipped";
  if (status === "in_progress") return "running";
  if (status === "queued" || status === "pending" || status === "waiting") return "queued";
  if (status === "completed" && !conclusion) return "passed";
  return "queued";
}

export function durationMs(start?: string | null, end?: string | null, now = Date.now()): number | null {
  if (!start) return null;
  const from = Date.parse(start);
  const to = end ? Date.parse(end) : now;
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return null;
  return to - from;
}

export function runningProgress(elapsedMs: number | null, typicalMs: number | null): number | null {
  if (elapsedMs == null) return null;
  const typical = typicalMs && typicalMs > 0 ? typicalMs : 60_000;
  return Math.max(4, Math.min(96, Math.round((elapsedMs / typical) * 100)));
}

export function canonicalStageId(name: string): string {
  const hit = STAGE_PATTERNS.find((stage) => stage.match.test(name));
  return hit?.id ?? (sanitizeText(name, 40).toLowerCase().replace(/[^a-z0-9]+/g, "-") || "stage");
}

export function mapJobsToStages(jobs: GhJob[], typicalByStage: Record<string, number> = {}, now = Date.now()): PipelineStage[] {
  const stages: PipelineStage[] = [];
  for (const job of jobs) {
    const steps = job.steps?.length
      ? job.steps
      : [{ name: job.name, status: job.status, conclusion: job.conclusion, number: 1, started_at: job.started_at, completed_at: job.completed_at }];
    for (const step of steps) {
      const name = truncateTitle(step.name || job.name || "step", 48);
      const id = canonicalStageId(name);
      const status = mapStepStatus(step.status, step.conclusion);
      const elapsed = durationMs(step.started_at, step.completed_at, now);
      const typical = typicalByStage[id] ?? null;
      stages.push({
        id: `${job.id ?? 0}-${step.number ?? stages.length}`,
        name,
        status,
        elapsedMs: elapsed,
        typicalMs: typical,
        progress: status === "running" ? runningProgress(elapsed, typical) : status === "passed" ? 100 : status === "failed" ? 100 : 0,
        jobId: job.id ?? null,
        stepNumber: step.number ?? null,
        logsUrl: job.html_url ?? null,
      });
    }
  }
  return stages;
}

export function collapseToCanonical(stages: PipelineStage[]): PipelineStage[] {
  return STAGE_PATTERNS.map((pattern) => {
    const matches = stages.filter((stage) => canonicalStageId(stage.name) === pattern.id);
    if (matches.length === 0) {
      return {
        id: pattern.id,
        name: pattern.name,
        status: "skipped" as StageStatus,
        elapsedMs: null,
        typicalMs: null,
        progress: 0,
        jobId: null,
        stepNumber: null,
        logsUrl: null,
      };
    }
    const rank: Record<StageStatus, number> = { failed: 5, running: 4, queued: 3, passed: 2, skipped: 1 };
    const worst = [...matches].sort((a, b) => rank[b.status] - rank[a.status])[0];
    return { ...worst, id: pattern.id, name: pattern.name };
  });
}

export function typicalDurations(runs: PipelineRun[]): Record<string, number> {
  const buckets: Record<string, number[]> = {};
  for (const run of runs) {
    for (const stage of run.stages) {
      if (stage.status === "passed" && stage.elapsedMs) {
        const id = canonicalStageId(stage.name);
        buckets[id] = buckets[id] ?? [];
        buckets[id].push(stage.elapsedMs);
      }
    }
  }
  const typical: Record<string, number> = {};
  for (const [id, values] of Object.entries(buckets)) {
    const sorted = [...values].sort((a, b) => a - b);
    typical[id] = sorted[Math.floor(sorted.length / 2)] ?? 60_000;
  }
  return typical;
}

export function pipelinePassRate(runs: Array<{ conclusion: string | null }>): number | null {
  const done = runs.filter((run) => run.conclusion);
  if (!done.length) return null;
  return Math.round((done.filter((run) => run.conclusion === "success").length / done.length) * 100);
}

export function durationTrend(runs: PipelineRun[]): number[] {
  return runs
    .filter((run) => run.durationMs != null)
    .slice(0, 12)
    .reverse()
    .map((run) => Math.round((run.durationMs ?? 0) / 1000));
}

export function findFailure(stages: PipelineStage[]): { job: string | null; step: string | null } {
  const failed = stages.find((stage) => stage.status === "failed");
  return { job: failed ? failed.name : null, step: failed ? failed.name : null };
}
