import type { PipelineRun } from "./pipeline";
import type { MilestoneProgress, RoadmapItem } from "./roadmap";

export function samplePipelines(): PipelineRun[] {
  const now = Date.now();
  return [
    run("overwatch", "Overwatch", "ci", "in_progress", null, now - 80_000, [
      stage("checkout", "Checkout", "passed", 8000, 9000),
      stage("install", "Install", "passed", 18000, 20000),
      stage("test", "Test", "running", 24000, 40000),
      stage("scan", "Scan", "queued", null, 25000),
      stage("build", "Build image", "queued", null, 50000),
      stage("publish", "Publish", "queued", null, 15000),
    ]),
    run("Nexus-Trader", "Nexus Trader", "ci", "completed", "success", now - 3_600_000, [
      stage("checkout", "Checkout", "passed", 7000, 9000),
      stage("install", "Install", "passed", 16000, 20000),
      stage("test", "Test", "passed", 31000, 40000),
      stage("scan", "Scan", "passed", 12000, 25000),
      stage("build", "Build image", "passed", 42000, 50000),
      stage("publish", "Publish", "skipped", null, 15000),
    ]),
    run("legacy-auth", "Ungrouped", "ci", "completed", "failure", now - 7_200_000, [
      stage("checkout", "Checkout", "passed", 6000, 9000),
      stage("install", "Install", "passed", 15000, 20000),
      stage("test", "Test", "failed", 22000, 40000),
      stage("scan", "Scan", "skipped", null, 25000),
      stage("build", "Build image", "skipped", null, 50000),
      stage("publish", "Publish", "skipped", null, 15000),
    ]),
  ];
}

export function sampleRoadmap(): { milestones: MilestoneProgress[]; items: RoadmapItem[] } {
  return {
    milestones: [
      { id: "overwatch-1", title: "Command center v1", repo: "overwatch", open: 2, closed: 6, progress: 75, dueOn: "2026-12-31T00:00:00Z", htmlUrl: null },
      { id: "HIVE-SECURITY-2", title: "Audit hardening", repo: "HIVE-SECURITY", open: 4, closed: 1, progress: 20, dueOn: "2027-01-15T00:00:00Z", htmlUrl: null },
    ],
    items: [
      item("idea-1", "Multi-region health probes", "potential", "issue", "ops-infra"),
      item("plan-1", "Signed release pipeline", "planned", "issue", "overwatch"),
      item("wip-1", "Pipeline stage telemetry", "in_progress", "pull", "overwatch"),
      item("ship-1", "Owner login and wizard", "shipped", "issue", "overwatch"),
    ],
  };
}

function run(
  repo: string,
  product: string,
  name: string,
  status: string,
  conclusion: string | null,
  created: number,
  stages: PipelineRun["stages"],
): PipelineRun {
  const failed = stages.find((item) => item.status === "failed");
  return {
    id: created,
    repo,
    product,
    name,
    status,
    conclusion,
    htmlUrl: `https://github.com/wizhardhacker1/${repo}/actions`,
    createdAt: new Date(created).toISOString(),
    updatedAt: new Date(created + 60_000).toISOString(),
    durationMs: stages.reduce((sum, item) => sum + (item.elapsedMs ?? 0), 0) || null,
    stages,
    failingJob: failed?.name ?? null,
    failingStep: failed?.name ?? null,
  };
}

function stage(
  id: string,
  name: string,
  status: PipelineRun["stages"][number]["status"],
  elapsedMs: number | null,
  typicalMs: number,
): PipelineRun["stages"][number] {
  return {
    id,
    name,
    status,
    elapsedMs,
    typicalMs,
    progress: status === "running" ? 60 : status === "passed" || status === "failed" ? 100 : 0,
    jobId: 1,
    stepNumber: 1,
    logsUrl: null,
  };
}

function item(id: string, title: string, status: RoadmapItem["status"], source: RoadmapItem["source"], repo: string): RoadmapItem {
  return {
    id,
    title,
    status,
    source,
    repo,
    progress: status === "shipped" ? 100 : status === "in_progress" ? 50 : 0,
    startDate: "2026-12-01T00:00:00Z",
    endDate: status === "shipped" ? "2026-12-20T00:00:00Z" : "2027-01-10T00:00:00Z",
    htmlUrl: null,
    labels: [status],
  };
}
