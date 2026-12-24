import { truncateTitle } from "../safe";
import type { DashboardSnapshot } from "../types";

export function buildCompactContext(snapshot: DashboardSnapshot, question: string): string {
  const q = question.toLowerCase();
  const lines: string[] = [];
  lines.push(`owner=${snapshot.owner} source=${snapshot.source}`);
  lines.push(
    `counts repos=${snapshot.stats.repoCount} open_prs=${snapshot.stats.openPrs} ci_pass=${snapshot.stats.ciPassRate ?? "n/a"} alerts=${snapshot.stats.securityAlerts}`,
  );

  const wantsCi = /fail|build|ci|workflow|action|today/.test(q);
  const wantsPr = /pr|pull|review/.test(q);
  const wantsSec = /secur|alert|cve|depend/.test(q);
  const wantsRepo = /repo|health|product|app/.test(q);
  const wantsLogs = /log|diff|stack|trace/.test(q);

  if (wantsCi || (!wantsPr && !wantsSec && !wantsRepo)) {
    const failed = snapshot.ci.filter((run) => run.conclusion === "failure").slice(0, 8);
    lines.push(`failed_builds=${failed.length}`);
    for (const run of failed) {
      lines.push(`- fail ${run.repo} ${truncateTitle(run.name, 40)} ${run.createdAt.slice(0, 10)}`);
    }
  }
  if (wantsPr || (!wantsCi && !wantsSec)) {
    lines.push(`open_prs=${snapshot.pulls.length}`);
    for (const pull of snapshot.pulls.slice(0, 8)) {
      lines.push(`- pr #${pull.number} ${pull.repo} ${truncateTitle(pull.title, 50)} by ${pull.author}`);
    }
  }
  if (wantsSec) {
    for (const alert of snapshot.security.slice(0, 8)) {
      lines.push(`- alert ${alert.repo} ${alert.severity} ${truncateTitle(alert.title, 50)}`);
    }
  }
  if (wantsRepo) {
    for (const repo of snapshot.repos.slice(0, 10)) {
      lines.push(`- repo ${repo.name} ${repo.status} prs=${repo.openPrs} alerts=${repo.alerts}`);
    }
  }
  if (wantsLogs) {
    lines.push("raw logs and diffs are not included; answer from the summaries above.");
  }
  return lines.join("\n").slice(0, 3500);
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}
