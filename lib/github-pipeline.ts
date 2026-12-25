import { cacheTtlMs } from "./env";
import { cached } from "./cache";
import { currentUser } from "./request-context";
import { getGithubLoginForUser, getGithubTokenForUser } from "./secrets";
import { fetchGithubSnapshot, getLastRateLimit } from "./github";
import {
  collapseToCanonical,
  durationMs,
  findFailure,
  mapJobsToStages,
  pipelinePassRate,
  typicalDurations,
  type GhJob,
  type PipelineRun,
} from "./pipeline";
import { samplePipelines } from "./sample-pipeline";
import { loadProducts } from "./registry";

const GITHUB_API = "https://api.github.com";

async function ghJson(pathname: string, fetchImpl: typeof fetch) {
  const token = getGithubTokenForUser();
  if (!token) throw new Error("no token");
  if (!pathname.startsWith("/")) throw new Error("invalid path");
  const response = await fetchImpl(`${GITHUB_API}${pathname}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "overwatch-dashboard",
    },
    cache: "no-store",
  });
  const json = await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, json };
}

export async function fetchPipelines(fetchImpl: typeof fetch = fetch) {
  const userId = currentUser()?.id ?? "anon";
  if (!getGithubTokenForUser()) {
    const runs = samplePipelines();
    return summarize(runs, "sample");
  }
  try {
    return await cached(`pipeline:${userId}`, Math.min(cacheTtlMs(), 30_000), () => loadLive(fetchImpl));
  } catch (error) {
    const reason = error instanceof Error ? error.message : "GitHub pipeline fetch failed.";
    return { ...summarize([], "sample"), source: "error" as const, error: reason, runs: [] };
  }
}

async function loadLive(fetchImpl: typeof fetch) {
  const snapshot = await fetchGithubSnapshot(fetchImpl);
  if (snapshot.source === "error") throw new Error(snapshot.warnings[0] ?? "GitHub pipeline fetch failed.");
  const owner = getGithubLoginForUser() ?? snapshot.owner;
  const products = loadProducts();
  const runs: PipelineRun[] = [];
  for (const repo of snapshot.repos.slice(0, 8)) {
    const full = repo.fullName || `${owner}/${repo.name}`;
    const runRes = await ghJson(`/repos/${full}/actions/runs?per_page=6`, fetchImpl);
    const workflowRuns =
      runRes.ok && runRes.json && typeof runRes.json === "object"
        ? ((runRes.json as { workflow_runs?: Array<Record<string, unknown>> }).workflow_runs ?? [])
        : [];
    for (const raw of workflowRuns.slice(0, 3)) {
      const runId = Number(raw.id ?? 0);
      const jobsRes = await ghJson(`/repos/${full}/actions/runs/${runId}/jobs?per_page=20`, fetchImpl);
      const jobs = jobsRes.ok && jobsRes.json && typeof jobsRes.json === "object" ? ((jobsRes.json as { jobs?: GhJob[] }).jobs ?? []) : [];
      const stages = collapseToCanonical(mapJobsToStages(jobs));
      const failure = findFailure(mapJobsToStages(jobs));
      const product = products.find((item) => item.repos.some((name) => name.toLowerCase() === repo.name.toLowerCase()))?.name ?? null;
      runs.push({
        id: runId,
        repo: repo.name,
        product,
        name: String(raw.name ?? "workflow"),
        status: String(raw.status ?? "unknown"),
        conclusion: raw.conclusion ? String(raw.conclusion) : null,
        htmlUrl: String(raw.html_url ?? ""),
        createdAt: String(raw.created_at ?? new Date().toISOString()),
        updatedAt: String(raw.updated_at ?? raw.created_at ?? new Date().toISOString()),
        durationMs: durationMs(String(raw.run_started_at ?? raw.created_at ?? ""), raw.updated_at ? String(raw.updated_at) : null),
        stages,
        failingJob: failure.job,
        failingStep: failure.step,
      });
    }
  }
  return summarize(runs, "live");
}

function summarize(runs: PipelineRun[], source: "live" | "sample" | "error") {
  const typical = typicalDurations(runs);
  const inProgress = runs.some((run) => run.status === "in_progress" || run.status === "queued");
  const rate = getLastRateLimit();
  const pollMs = inProgress ? (rate.remaining != null && rate.remaining < 50 ? 60_000 : 15_000) : 60_000;
  return {
    source,
    fetchedAt: new Date().toISOString(),
    pollMs,
    inProgress,
    passRate: pipelinePassRate(runs),
    typical,
    runs,
    rateLimit: rate,
  };
}

export async function fetchJobLogs(repo: string, jobId: number, fetchImpl: typeof fetch = fetch): Promise<string> {
  if (!/^[\w.-]+$/.test(repo) || !Number.isInteger(jobId) || jobId <= 0) throw new Error("invalid");
  if (!getGithubTokenForUser()) {
    return "Sample log: Test failed at assertion login gate.\nSee the workflow run for full logs.";
  }
  const owner = getGithubLoginForUser();
  if (!owner) throw new Error("no owner");
  const token = getGithubTokenForUser();
  const response = await fetchImpl(`${GITHUB_API}/repos/${owner}/${repo}/actions/jobs/${jobId}/logs`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "User-Agent": "overwatch-dashboard",
    },
    redirect: "manual",
    cache: "no-store",
  });
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get("location");
    if (!location) return "";
    const url = new URL(location);
    const allowed = url.hostname === "github.com" || url.hostname.endsWith(".githubusercontent.com") || url.hostname.endsWith(".github.com");
    if (!allowed || url.protocol !== "https:") throw new Error("blocked_redirect");
    const logRes = await fetchImpl(url, { cache: "no-store" });
    const text = await logRes.text();
    return text.slice(0, 20_000);
  }
  const text = await response.text();
  return text.slice(0, 20_000);
}
