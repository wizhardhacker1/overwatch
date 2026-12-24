import { describe, expect, it } from "vitest";
import {
  collapseToCanonical,
  mapJobsToStages,
  mapStepStatus,
  pipelinePassRate,
  runningProgress,
} from "../lib/pipeline";

describe("pipeline mapping", () => {
  it("maps job steps into stage statuses", () => {
    expect(mapStepStatus("completed", "success")).toBe("passed");
    expect(mapStepStatus("in_progress", null)).toBe("running");
    expect(mapStepStatus("queued", null)).toBe("queued");
    expect(mapStepStatus("completed", "failure")).toBe("failed");
    expect(mapStepStatus("completed", "skipped")).toBe("skipped");
  });

  it("collapses workflow steps into the canonical pipeline", () => {
    const stages = mapJobsToStages([
      {
        id: 9,
        name: "ci",
        status: "in_progress",
        steps: [
          { name: "Checkout", status: "completed", conclusion: "success", number: 1, started_at: "2026-12-24T00:00:00Z", completed_at: "2026-12-24T00:00:08Z" },
          { name: "npm ci", status: "completed", conclusion: "success", number: 2 },
          { name: "npm test", status: "in_progress", number: 3, started_at: "2026-12-24T00:00:20Z" },
          { name: "trivy scan", status: "queued", number: 4 },
        ],
      },
    ]);
    const canonical = collapseToCanonical(stages);
    expect(canonical.map((stage) => stage.id)).toEqual(["checkout", "install", "test", "scan", "build", "publish"]);
    expect(canonical.find((stage) => stage.id === "test")?.status).toBe("running");
    expect(canonical.find((stage) => stage.id === "scan")?.status).toBe("queued");
  });

  it("computes pass rate and running progress", () => {
    expect(pipelinePassRate([{ conclusion: "success" }, { conclusion: "failure" }, { conclusion: null }])).toBe(50);
    expect(runningProgress(30_000, 60_000)).toBe(50);
  });
});
