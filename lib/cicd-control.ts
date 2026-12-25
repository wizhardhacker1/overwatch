import { randomBytes } from "node:crypto";
import { githubApiBase } from "./env";
import { currentUser, requireUserId } from "./request-context";
import { getGithubTokenForUser } from "./secrets";
import { assertPublicProbeUrl } from "./ssrf";
import { getDb } from "./store";
import {
  STARTER_TEMPLATES,
  renderDebugWorkflow,
  renderGitopsManifest,
  renderOidc,
  renderRolloutYaml,
  renderTemplate,
  replayCommand,
  type TemplateOptions,
} from "./cicd-templates";

const REPO = /^[\w.-]+\/[\w.-]+$/;
const BRANCH = /^(?!.*\.\.)[A-Za-z0-9._/-]{1,80}$/;
const WORKFLOW_PATH = /^\.github\/workflows\/[A-Za-z0-9._-]+\.ya?ml$/;
const NAME = /^[A-Za-z0-9._: /-]{1,80}$/;

function id() {
  return randomBytes(8).toString("hex");
}

function now() {
  return new Date().toISOString();
}

export function audit(kind: string, detail: string) {
  getDb()
    .prepare("INSERT INTO cicd_audit(id, user_id, kind, detail, created_at) VALUES(?, ?, ?, ?, ?)")
    .run(id(), requireUserId(), kind.slice(0, 40), detail.slice(0, 500), now());
}

export function listAudit() {
  return getDb()
    .prepare("SELECT id, kind, detail, created_at FROM cicd_audit WHERE user_id = ? ORDER BY created_at DESC LIMIT 40")
    .all(requireUserId());
}

export function listTemplates() {
  const saved = getDb()
    .prepare("SELECT slug, name, version, yaml, updated_at FROM cicd_templates WHERE user_id = ? ORDER BY slug, version DESC")
    .all(requireUserId()) as Array<{ slug: string; name: string; version: number; yaml: string; updated_at: string }>;
  return STARTER_TEMPLATES.map((starter) => {
    const latest = saved.find((row) => row.slug === starter.slug);
    return {
      ...starter,
      version: latest?.version ?? 1,
      yaml: latest?.yaml ?? renderTemplate(starter.slug),
      source: latest ? "local" : "builtin",
      updatedAt: latest?.updated_at ?? null,
    };
  });
}

export function saveTemplate(slug: string, yaml: string) {
  if (!STARTER_TEMPLATES.some((item) => item.slug === slug)) throw new Error("invalid_template");
  if (!yaml.trim() || yaml.length > 20_000) throw new Error("invalid_yaml");
  const current = getDb()
    .prepare("SELECT MAX(version) AS version FROM cicd_templates WHERE user_id = ? AND slug = ?")
    .get(requireUserId(), slug) as { version: number | null };
  const version = Number(current.version ?? 0) + 1;
  const starter = STARTER_TEMPLATES.find((item) => item.slug === slug)!;
  getDb()
    .prepare("INSERT INTO cicd_templates(id, user_id, slug, name, version, yaml, updated_at) VALUES(?, ?, ?, ?, ?, ?, ?)")
    .run(id(), requireUserId(), slug, starter.name, version, yaml, now());
  audit("template_saved", `${slug} v${version}`);
  return { slug, version };
}

export function buildWorkflow(options: TemplateOptions & { slug?: string }) {
  return renderTemplate(options.slug === "parallel-matrix" ? "parallel-matrix" : "smart-caching", options);
}

async function githubWrite(method: string, pathname: string, body?: unknown, fetchImpl: typeof fetch = fetch) {
  const token = getGithubTokenForUser();
  if (!token) throw new Error("github_token_required");
  if (!pathname.startsWith("/repos/")) throw new Error("invalid_github_path");
  const response = await fetchImpl(`${githubApiBase()}${pathname}`, {
    method,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "overwatch-dashboard",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, json };
}

export async function openTemplatePr(input: { repo: string; branch: string; path: string; yaml: string }, fetchImpl: typeof fetch = fetch) {
  if (!REPO.test(input.repo) || !BRANCH.test(input.branch) || !WORKFLOW_PATH.test(input.path)) throw new Error("invalid_pr_target");
  if (!input.yaml.trim() || input.yaml.length > 20_000) throw new Error("invalid_yaml");
  const repo = await githubWrite("GET", `/repos/${input.repo}`, undefined, fetchImpl);
  const base = repo.ok && repo.json && typeof repo.json === "object" ? String((repo.json as { default_branch?: string }).default_branch ?? "main") : "";
  if (!base) throw new Error("github_repo_unavailable");
  const ref = await githubWrite("GET", `/repos/${input.repo}/git/ref/heads/${encodeURIComponent(base)}`, undefined, fetchImpl);
  const sha = ref.ok && ref.json && typeof ref.json === "object" ? String((ref.json as { object?: { sha?: string } }).object?.sha ?? "") : "";
  if (!sha) throw new Error("github_ref_unavailable");
  const created = await githubWrite("POST", `/repos/${input.repo}/git/refs`, { ref: `refs/heads/${input.branch}`, sha }, fetchImpl);
  if (!created.ok && created.status !== 422) throw new Error("github_branch_failed");
  const put = await githubWrite(
    "PUT",
    `/repos/${input.repo}/contents/${input.path}`,
    {
      message: `Add ${input.path} from Overwatch`,
      content: Buffer.from(input.yaml).toString("base64"),
      branch: input.branch,
    },
    fetchImpl,
  );
  if (!put.ok) throw new Error("github_file_failed");
  const pull = await githubWrite(
    "POST",
    `/repos/${input.repo}/pulls`,
    { title: `Add ${input.path}`, head: input.branch, base, body: "Opened from the Overwatch CI/CD control plane." },
    fetchImpl,
  );
  if (!pull.ok) throw new Error("github_pr_failed");
  const url = pull.json && typeof pull.json === "object" ? String((pull.json as { html_url?: string }).html_url ?? "") : "";
  audit("template_pr", `${input.repo} ${input.path}`);
  return { url };
}

export async function listRunners(repo: string, fetchImpl: typeof fetch = fetch) {
  if (!REPO.test(repo)) throw new Error("invalid_repo");
  if (!getGithubTokenForUser()) {
    return { source: "local", runners: [], note: "Connect GitHub to read self-hosted runners. Labels below are local setup guidance." };
  }
  const result = await githubWrite("GET", `/repos/${repo}/actions/runners`, undefined, fetchImpl);
  if (result.status === 403 || result.status === 404) {
    return { source: "github", runners: [], note: "The GitHub token cannot read runners for this repository." };
  }
  if (!result.ok) throw new Error("github_runners_failed");
  const runners = result.json && typeof result.json === "object" ? ((result.json as { runners?: unknown[] }).runners ?? []) : [];
  return { source: "github", runners, note: "Live GitHub self-hosted runners." };
}

export function runnerSnippet(label: string) {
  const safe = /^[A-Za-z0-9._-]{1,40}$/.test(label) ? label : "self-hosted";
  return `runs-on: [self-hosted, ${safe}]\n# Register an ephemeral runner with a short-lived registration token. Do not commit the token.`;
}

export async function saveRollout(input: {
  projectId: string;
  strategy: string;
  stages: string;
  maxErrorRate: number;
  maxP95Ms: number;
  healthUrl: string;
  repo: string;
  workflow: string;
}) {
  if (!NAME.test(input.projectId) || !REPO.test(input.repo) || !/^[\w.-]+\.ya?ml$/.test(input.workflow)) throw new Error("invalid_rollout");
  if (input.strategy !== "canary" && input.strategy !== "blue-green") throw new Error("invalid_strategy");
  if (!/^(\d{1,3})(,\d{1,3}){0,5}$/.test(input.stages)) throw new Error("invalid_stages");
  await assertPublicProbeUrl(input.healthUrl);
  const rowId = id();
  getDb()
    .prepare(
      `INSERT INTO cicd_rollouts(id, user_id, project_id, strategy, stages, max_error_rate, max_p95_ms, health_url, repo, workflow, updated_at)
       VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(rowId, requireUserId(), input.projectId, input.strategy, input.stages, input.maxErrorRate, input.maxP95Ms, input.healthUrl, input.repo, input.workflow, now());
  audit("rollout_saved", `${input.projectId} ${input.strategy}`);
  return { id: rowId, yaml: renderRolloutYaml(input) };
}

export function listRollouts() {
  return getDb().prepare("SELECT * FROM cicd_rollouts WHERE user_id = ? ORDER BY updated_at DESC").all(requireUserId());
}

export async function dispatchRollback(rolloutId: string, fetchImpl: typeof fetch = fetch) {
  const row = getDb().prepare("SELECT * FROM cicd_rollouts WHERE id = ? AND user_id = ?").get(rolloutId, requireUserId()) as
    | { repo: string; workflow: string }
    | undefined;
  if (!row) throw new Error("not_found");
  const result = await githubWrite(
    "POST",
    `/repos/${row.repo}/actions/workflows/${encodeURIComponent(row.workflow)}/dispatches`,
    { ref: "main", inputs: { action: "rollback" } },
    fetchImpl,
  );
  if (!result.ok && result.status !== 204) throw new Error("rollback_dispatch_failed");
  audit("rollback_dispatch", `${row.repo} ${row.workflow}`);
  return { ok: true };
}

export function saveGitops(input: {
  projectId: string;
  repo: string;
  branch: string;
  manifestPath: string;
  cluster: string;
  namespace: string;
  tool: string;
}) {
  if (!NAME.test(input.projectId) || !REPO.test(input.repo) || !BRANCH.test(input.branch)) throw new Error("invalid_gitops");
  if (!/^[A-Za-z0-9._/-]{1,80}$/.test(input.manifestPath) || input.manifestPath.includes("..")) throw new Error("invalid_manifest_path");
  if (!NAME.test(input.cluster) || !NAME.test(input.namespace)) throw new Error("invalid_gitops");
  if (input.tool !== "ArgoCD" && input.tool !== "Flux") throw new Error("invalid_tool");
  const rowId = id();
  getDb()
    .prepare(
      `INSERT INTO cicd_gitops(id, user_id, project_id, repo, branch, manifest_path, cluster, namespace, tool, updated_at)
       VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(rowId, requireUserId(), input.projectId, input.repo, input.branch, input.manifestPath, input.cluster, input.namespace, input.tool, now());
  getDb()
    .prepare("INSERT INTO cicd_sync_log(id, user_id, target_id, status, detail, created_at) VALUES(?, ?, ?, ?, ?, ?)")
    .run(id(), requireUserId(), rowId, "registered", "Local GitOps target saved. Cluster sync is not queried until a live controller is connected.", now());
  audit("gitops_saved", `${input.tool} ${input.repo}`);
  return {
    id: rowId,
    yaml: renderGitopsManifest({
      tool: input.tool,
      repo: input.repo,
      branch: input.branch,
      manifestPath: input.manifestPath,
      cluster: input.cluster,
      namespace: input.namespace,
    }),
  };
}

export function listGitops() {
  const targets = getDb().prepare("SELECT * FROM cicd_gitops WHERE user_id = ? ORDER BY updated_at DESC").all(requireUserId());
  const log = getDb().prepare("SELECT * FROM cicd_sync_log WHERE user_id = ? ORDER BY created_at DESC LIMIT 20").all(requireUserId());
  return { targets, log };
}

export function saveGate(input: { environment: string; windowStart: string; windowEnd: string; approvers: string }) {
  if (input.environment !== "staging" && input.environment !== "production") throw new Error("invalid_environment");
  if (!/^\d{2}:\d{2}$/.test(input.windowStart) || !/^\d{2}:\d{2}$/.test(input.windowEnd)) throw new Error("invalid_window");
  const approvers = input.approvers
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter((item) => /^[a-z0-9._-]{3,40}$/.test(item))
    .slice(0, 12);
  getDb()
    .prepare(
      `INSERT INTO cicd_gates(id, user_id, environment, window_start, window_end, approvers, updated_at)
       VALUES(?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, environment) DO UPDATE SET window_start = excluded.window_start, window_end = excluded.window_end, approvers = excluded.approvers, updated_at = excluded.updated_at`,
    )
    .run(id(), requireUserId(), input.environment, input.windowStart, input.windowEnd, approvers.join(","), now());
  audit("gate_saved", input.environment);
  return { environment: input.environment, approvers };
}

export function listGates() {
  return {
    gates: getDb().prepare("SELECT environment, window_start, window_end, approvers FROM cicd_gates WHERE user_id = ?").all(requireUserId()),
    promotions: getDb().prepare("SELECT * FROM cicd_promotions WHERE user_id = ? ORDER BY created_at DESC LIMIT 30").all(requireUserId()),
  };
}

export function requestPromotion(projectId: string, environment: string) {
  if (!NAME.test(projectId) || (environment !== "staging" && environment !== "production")) throw new Error("invalid_promotion");
  const rowId = id();
  getDb()
    .prepare(
      `INSERT INTO cicd_promotions(id, user_id, project_id, environment, status, requested_by, note, created_at)
       VALUES(?, ?, ?, ?, 'pending', ?, '', ?)`,
    )
    .run(rowId, requireUserId(), projectId, environment, currentUser()?.username ?? "", now());
  audit("promotion_requested", `${projectId} ${environment}`);
  return { id: rowId, status: "pending" };
}

function withinWindow(start: string, end: string) {
  const stamp = new Date().toISOString().slice(11, 16);
  return start <= end ? stamp >= start && stamp <= end : stamp >= start || stamp <= end;
}

export function decidePromotion(promotionId: string, decision: "approved" | "rejected", note: string) {
  const user = currentUser();
  if (!user) throw new Error("forbidden");
  const promotion = getDb().prepare("SELECT * FROM cicd_promotions WHERE id = ? AND user_id = ?").get(promotionId, user.id) as
    | { status: string; environment: string }
    | undefined;
  if (!promotion) throw new Error("not_found");
  if (promotion.status !== "pending") throw new Error("already_decided");
  const gate = getDb().prepare("SELECT * FROM cicd_gates WHERE user_id = ? AND environment = ?").get(user.id, promotion.environment) as
    | { window_start: string; window_end: string; approvers: string }
    | undefined;
  const approvers = (gate?.approvers ?? "").split(",").filter(Boolean);
  if (user.role !== "admin" && !approvers.includes(user.username)) throw new Error("forbidden");
  if (decision === "approved" && gate && !withinWindow(gate.window_start, gate.window_end)) throw new Error("outside_window");
  getDb()
    .prepare("UPDATE cicd_promotions SET status = ?, decided_by = ?, decided_at = ?, note = ? WHERE id = ? AND user_id = ? AND status = 'pending'")
    .run(decision, user.username, now(), note.slice(0, 200), promotionId, user.id);
  audit("promotion_decided", `${promotionId} ${decision}`);
  return { id: promotionId, status: decision };
}

export async function inspectEnvironments(repo: string, fetchImpl: typeof fetch = fetch) {
  if (!REPO.test(repo)) throw new Error("invalid_repo");
  if (!getGithubTokenForUser()) return { source: "local", environments: [], note: "Connect GitHub to inspect repository environments." };
  const result = await githubWrite("GET", `/repos/${repo}/environments`, undefined, fetchImpl);
  if (!result.ok) return { source: "github", environments: [], note: "GitHub environments are unavailable for this token." };
  const environments = result.json && typeof result.json === "object" ? ((result.json as { environments?: unknown[] }).environments ?? []) : [];
  return { source: "github", environments, note: "Live GitHub environments." };
}

export function saveFlaky(repo: string, testName: string) {
  if (!/^[\w.-]+$/.test(repo) || !NAME.test(testName)) throw new Error("invalid_flaky");
  const rowId = id();
  getDb()
    .prepare("INSERT INTO cicd_flaky(id, user_id, repo, test_name, status, updated_at) VALUES(?, ?, ?, ?, 'quarantined', ?)")
    .run(rowId, requireUserId(), repo, testName, now());
  audit("flaky_flagged", `${repo} ${testName}`);
  return { id: rowId };
}

export function setFlakyStatus(flakyId: string, status: string) {
  if (status !== "quarantined" && status !== "resolved") throw new Error("invalid_status");
  const result = getDb().prepare("UPDATE cicd_flaky SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?").run(status, now(), flakyId, requireUserId());
  if (!result.changes) throw new Error("not_found");
  audit("flaky_status", `${flakyId} ${status}`);
}

export function listFlaky() {
  const rows = getDb().prepare("SELECT * FROM cicd_flaky WHERE user_id = ? ORDER BY updated_at DESC").all(requireUserId()) as Array<{
    test_name: string;
    status: string;
  }>;
  return {
    rows,
    ignoreList: rows.filter((row) => row.status === "quarantined").map((row) => row.test_name),
  };
}

export function oidcBundle(provider: string, repo: string) {
  if (provider !== "aws" && provider !== "gcp" && provider !== "azure") throw new Error("invalid_provider");
  if (!REPO.test(repo)) throw new Error("invalid_repo");
  return renderOidc(provider, repo);
}

export function debugBundle(actors: string[]) {
  return renderDebugWorkflow(actors);
}

export function localReplay(repo: string, workflow: string, job: string) {
  return replayCommand(repo, workflow, job);
}

export function controlSnapshot() {
  return {
    templates: listTemplates(),
    rollouts: listRollouts(),
    gitops: listGitops(),
    gates: listGates(),
    flaky: listFlaky(),
    audit: listAudit(),
  };
}
