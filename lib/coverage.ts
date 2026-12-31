import { sanitizeText } from "./safe";
import { getDb } from "./store";
import { requireUserId } from "./request-context";

const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export function parseCoverageRepo(value: unknown): string | null {
  const repo = sanitizeText(value, 100);
  if (!repo || repo.length > 100 || !REPO_RE.test(repo)) return null;
  return repo;
}

export function parseCoveragePercent(value: unknown): number | null {
  const coverage = Number(value);
  if (!Number.isFinite(coverage) || coverage < 0 || coverage > 100) return null;
  return coverage;
}

export function saveCoverageUpload(repo: string, coverage: number) {
  getDb()
    .prepare(
      `INSERT INTO coverage_uploads(user_id, repo, coverage, uploaded_at) VALUES(?, ?, ?, ?)
       ON CONFLICT(user_id, repo) DO UPDATE SET coverage = excluded.coverage, uploaded_at = excluded.uploaded_at`,
    )
    .run(requireUserId(), repo, coverage, new Date().toISOString());
}

export function recordCoverageUpload(repoValue: unknown, coverageValue: unknown): Response {
  const repo = parseCoverageRepo(repoValue);
  const coverage = parseCoveragePercent(coverageValue);
  if (!repo || coverage == null) {
    return Response.json({ error: "invalid_coverage" }, { status: 400 });
  }
  saveCoverageUpload(repo, coverage);
  return Response.json({ ok: true, repo, coverage });
}

export function latestCoverage(userId: string): { coverage: number } | undefined {
  return getDb()
    .prepare("SELECT coverage FROM coverage_uploads WHERE user_id = ? ORDER BY uploaded_at DESC LIMIT 1")
    .get(userId) as { coverage: number } | undefined;
}
