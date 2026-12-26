import { createHash } from "node:crypto";
import { truncateTitle } from "../safe";
import type { DashboardSnapshot } from "../types";
import { countTextTokens } from "./tokens";

type OpsLike = {
  dora: { deploymentFrequency: number; leadTimeHours: number | null; changeFailureRate: number | null; mttrHours: number | null };
  quality: { bugsOpen: number; bugRatio: number; coverage: number | null; coverageStatus: string };
  sprint: { name: string; committed: number; completed: number; progress: number; atRisk?: boolean };
  health: { pipelinePassRate: number | null };
};

export function dataVersion(snapshot: DashboardSnapshot, ops: OpsLike): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        stats: snapshot.stats,
        ci: snapshot.ci.map((run) => [run.id, run.conclusion, run.repo, run.name]),
        pulls: snapshot.pulls.map((pull) => [pull.id, pull.number, pull.title, pull.repo]),
        security: snapshot.security.map((alert) => alert.id),
        dora: ops.dora,
        quality: ops.quality,
        sprint: ops.sprint,
        pass: ops.health.pipelinePassRate,
      }),
    )
    .digest("hex")
    .slice(0, 16);
}

export function buildCompactContext(snapshot: DashboardSnapshot, question: string, ops?: OpsLike): string {
  const q = question.toLowerCase();
  const lines: string[] = [];
  lines.push(`repos=${snapshot.stats.repoCount} prs=${snapshot.stats.openPrs} ci=${snapshot.stats.ciPassRate ?? "n/a"} alerts=${snapshot.stats.securityAlerts}`);

  const wantsCi = /fail|build|ci|workflow|action|pipeline|today/.test(q);
  const wantsPr = /pr|pull|review/.test(q);
  const wantsSec = /secur|alert|cve|depend|bug/.test(q);
  const wantsRepo = /repo|attention|issue|needs_attention|product|app/.test(q);
  const wantsSprint = /sprint|goal|milestone|on track/.test(q);
  const wantsDora = /dora|deploy|lead time|mttr|frequency|incident/.test(q);
  const wantsLogs = /log|diff|stack|trace/.test(q);
  const generic = !wantsCi && !wantsPr && !wantsSec && !wantsRepo && !wantsSprint && !wantsDora;

  if (ops && (wantsDora || generic)) {
    lines.push(`dora freq=${ops.dora.deploymentFrequency} lead_h=${ops.dora.leadTimeHours} cfr=${ops.dora.changeFailureRate} mttr_h=${ops.dora.mttrHours}`);
  }
  if (ops && (wantsSec || generic)) {
    lines.push(`bugs=${ops.quality.bugsOpen} bug_ratio=${ops.quality.bugRatio} coverage=${ops.quality.coverage ?? ops.quality.coverageStatus}`);
  }
  if (ops && (wantsSprint || generic)) {
    lines.push(`sprint ${ops.sprint.name} ${ops.sprint.completed}/${ops.sprint.committed} progress=${ops.sprint.progress} at_risk=${ops.sprint.atRisk ?? false}`);
  }
  if (ops && (wantsCi || generic)) {
    lines.push(`pipeline_pass=${ops.health.pipelinePassRate}`);
  }

  if (wantsCi || generic) {
    const failed = snapshot.ci.filter((run) => run.conclusion === "failure").slice(0, 6);
    lines.push(`failed_builds=${failed.length}`);
    for (const run of failed) {
      lines.push(`- fail ${run.repo} ${truncateTitle(run.name, 32)} ${run.createdAt.slice(0, 10)}`);
    }
  }
  if (wantsPr) {
    for (const pull of snapshot.pulls.slice(0, 6)) {
      lines.push(`- pr #${pull.number} ${pull.repo} ${truncateTitle(pull.title, 40)}`);
    }
  }
  if (wantsSec) {
    for (const alert of snapshot.security.slice(0, 6)) {
      lines.push(`- alert ${alert.repo} ${alert.severity} ${truncateTitle(alert.title, 40)}`);
    }
  }
  if (wantsRepo) {
    const explain = /attention|why|issue|sync/.test(q);
    if (explain) lines.push(`sync=${snapshot.syncedAt ?? snapshot.fetchedAt}`);
    for (const repo of snapshot.repos.slice(0, 8)) {
      lines.push(`- repo ${repo.name} ${repo.status} prs=${repo.openPrs} alerts=${repo.alerts}${explain && repo.healthReasons.length ? ` reasons=${repo.healthReasons.join("; ")}` : ""}`);
    }
    for (const issue of snapshot.issues.slice(0, 4)) {
      lines.push(`- issue #${issue.number} ${issue.repo} ${truncateTitle(issue.title, 40)}`);
    }
  }
  if (wantsLogs) {
    lines.push("raw logs and diffs are not loaded.");
  }
  return lines.join("\n").slice(0, 1800);
}

export function estimateTokens(text: string): number {
  return Math.max(1, countTextTokens(text));
}
