import { randomBytes } from "node:crypto";
import { githubApiBase } from "./env";
import { fetchGithubSnapshot, fetchLatestRelease } from "./github";
import { fetchPipelines } from "./github-pipeline";
import { fetchRoadmap } from "./github-roadmap";
import { mapPool } from "./pool";
import { renderSafeMarkdown, sanitizeMarkdownSource } from "./markdown";
import { fetchBitbucketSnapshot, fetchJiraSprint, getBitbucketAuth, getJiraAuth } from "./providers";
import { currentUser, requireUserId } from "./request-context";
import { loadProducts } from "./registry";
import { sanitizeText } from "./safe";
import { getDb } from "./store";
import { getGithubLoginForUser, getGithubTokenForUser } from "./secrets";
import { getUserByUsername } from "./users";

export type ProjectRole = "owner" | "editor" | "viewer";

export type ProjectRow = {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  source: string;
  repos_json: string;
  owners_json: string;
  links_json: string;
  environments_json: string;
};

function slug(value: string): string {
  return sanitizeText(value, 60).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || randomBytes(4).toString("hex");
}

export function memberRole(projectId: string, userId = requireUserId()): ProjectRole | null {
  const project = getDb().prepare("SELECT owner_id FROM projects WHERE id = ?").get(projectId) as { owner_id: string } | undefined;
  if (!project) return null;
  if (project.owner_id === userId) return "owner";
  const row = getDb().prepare("SELECT role FROM project_members WHERE project_id = ? AND user_id = ?").get(projectId, userId) as
    | { role: ProjectRole }
    | undefined;
  if (row) return row.role;
  if (currentUser()?.role === "admin") return "editor";
  return null;
}

export function canEdit(role: ProjectRole | null): boolean {
  return role === "owner" || role === "editor";
}

function upsertDiscovered(input: {
  id: string;
  name: string;
  source: string;
  repos: string[];
  description?: string;
}) {
  const userId = requireUserId();
  const now = new Date().toISOString();
  const existing = getDb().prepare("SELECT id FROM projects WHERE id = ?").get(input.id) as { id: string } | undefined;
  if (!existing) {
    getDb()
      .prepare(
        `INSERT INTO projects(id, owner_id, name, description, source, repos_json, owners_json, links_json, environments_json, created_at, updated_at)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.id,
        userId,
        input.name,
        input.description ?? "",
        input.source,
        JSON.stringify(input.repos),
        JSON.stringify([getGithubLoginForUser() ?? currentUser()?.username ?? "owner"]),
        JSON.stringify([]),
        JSON.stringify(["production"]),
        now,
        now,
      );
    getDb().prepare("INSERT OR IGNORE INTO project_members(project_id, user_id, role) VALUES(?, ?, ?)").run(input.id, userId, "owner");
    if (input.source !== "manual") {
      upsertFeature(input.id, {
        title: `${input.name} telemetry`,
        description: "Shipped from the latest release train.",
        status: "shipped",
        priority: "medium",
        progress: 100,
      });
      upsertFeature(input.id, {
        title: `${input.name} next milestone`,
        description: "Planned follow-up work.",
        status: "planned",
        targetDate: "2026-12-31T00:00:00Z",
        startDate: "2026-12-01T00:00:00Z",
      });
      upsertFeature(input.id, {
        title: `${input.name} idea`,
        status: "potential",
        kind: "idea",
      });
    }
  }
}

export async function discoverProjects() {
  const userId = requireUserId();
  const snapshot = await fetchGithubSnapshot();
  const products = loadProducts();
  const assigned = new Set<string>();
  for (const product of products) {
    const repos = snapshot.repos.filter((repo) => product.repos.some((name) => name.toLowerCase() === repo.name.toLowerCase()));
    if (!repos.length) continue;
    repos.forEach((repo) => assigned.add(repo.name.toLowerCase()));
    upsertDiscovered({
      id: `${userId.slice(0, 8)}-${product.id}`,
      name: product.name,
      source: "github",
      repos: repos.map((repo) => repo.name),
      description: `${product.name} grouped from connected repositories.`,
    });
  }
  for (const repo of snapshot.repos.filter((item) => !assigned.has(item.name.toLowerCase()))) {
    upsertDiscovered({
      id: `${userId.slice(0, 8)}-gh-${slug(repo.name)}`,
      name: repo.name,
      source: "github",
      repos: [repo.name],
      description: repo.fullName,
    });
  }
  const bitbucket = await fetchBitbucketSnapshot();
  for (const repo of bitbucket?.repos ?? []) {
    const name = repo.name ?? repo.full_name ?? "bitbucket-repo";
    upsertDiscovered({
      id: `${userId.slice(0, 8)}-bb-${slug(name)}`,
      name,
      source: "bitbucket",
      repos: [name],
    });
  }
  if (getJiraAuth()) {
    const sprint = await fetchJiraSprint();
    if (sprint) {
      upsertDiscovered({
        id: `${userId.slice(0, 8)}-jira-${slug(sprint.name)}`,
        name: sprint.name,
        source: "jira",
        repos: [],
        description: "Jira project discovered from the active board.",
      });
    }
  }
}

export function listVisibleProjects(): ProjectRow[] {
  const userId = requireUserId();
  const admin = currentUser()?.role === "admin";
  if (admin) {
    return getDb().prepare("SELECT * FROM projects ORDER BY name ASC").all() as ProjectRow[];
  }
  return getDb()
    .prepare(
      `SELECT p.* FROM projects p
       LEFT JOIN project_members m ON m.project_id = p.id AND m.user_id = ?
       WHERE p.owner_id = ? OR m.user_id = ?
       ORDER BY p.name ASC`,
    )
    .all(userId, userId, userId) as ProjectRow[];
}

export function getProject(id: string): ProjectRow | undefined {
  return getDb().prepare("SELECT * FROM projects WHERE id = ?").get(id) as ProjectRow | undefined;
}

export function createManualProject(input: { name: string; description?: string; repos?: string[] }) {
  const userId = requireUserId();
  const id = `${userId.slice(0, 8)}-manual-${slug(input.name)}-${randomBytes(2).toString("hex")}`;
  upsertDiscovered({
    id,
    name: sanitizeText(input.name, 80) || "Untitled project",
    source: "manual",
    repos: (input.repos ?? []).map((repo) => sanitizeText(repo, 80)).filter(Boolean),
    description: sanitizeMarkdownSource(input.description ?? "", 2000),
  });
  return getProject(id)!;
}

export function updateProject(id: string, patch: { name?: string; description?: string; links?: string[]; environments?: string[] }) {
  const role = memberRole(id);
  if (!canEdit(role)) throw new Error("forbidden");
  const current = getProject(id);
  if (!current) throw new Error("not_found");
  getDb()
    .prepare("UPDATE projects SET name = ?, description = ?, links_json = ?, environments_json = ?, updated_at = ? WHERE id = ?")
    .run(
      patch.name ? sanitizeText(patch.name, 80) : current.name,
      patch.description !== undefined ? sanitizeMarkdownSource(patch.description, 2000) : current.description,
      patch.links ? JSON.stringify(patch.links.map((link) => sanitizeText(link, 200))) : current.links_json,
      patch.environments ? JSON.stringify(patch.environments.map((item) => sanitizeText(item, 40))) : current.environments_json,
      new Date().toISOString(),
      id,
    );
}

export function addMember(projectId: string, username: string, role: ProjectRole) {
  if (memberRole(projectId) !== "owner" && currentUser()?.role !== "admin") throw new Error("forbidden");
  const user = getUserByUsername(username.toLowerCase());
  if (!user) throw new Error("user_not_found");
  getDb()
    .prepare("INSERT INTO project_members(project_id, user_id, role) VALUES(?, ?, ?) ON CONFLICT(project_id, user_id) DO UPDATE SET role = excluded.role")
    .run(projectId, user.id, role);
}

export function listFeatures(projectId: string) {
  return getDb()
    .prepare("SELECT * FROM project_features WHERE project_id = ? ORDER BY votes DESC, updated_at DESC")
    .all(projectId) as Array<Record<string, unknown>>;
}

export function upsertFeature(projectId: string, input: {
  id?: string;
  title: string;
  description?: string;
  priority?: string;
  status?: string;
  owner?: string;
  targetDate?: string | null;
  startDate?: string | null;
  progress?: number;
  linkedRepo?: string;
  linkedIssue?: string;
  jiraKey?: string;
  kind?: string;
}) {
  if (!canEdit(memberRole(projectId))) throw new Error("forbidden");
  const now = new Date().toISOString();
  const status = ["potential", "planned", "in_progress", "shipped"].includes(input.status ?? "") ? input.status! : "potential";
  const priority = ["low", "medium", "high", "critical"].includes(input.priority ?? "") ? input.priority! : "medium";
  if (input.id) {
    const existing = getDb().prepare("SELECT * FROM project_features WHERE id = ? AND project_id = ?").get(input.id, projectId);
    if (!existing) throw new Error("not_found");
    getDb()
      .prepare(
        `UPDATE project_features SET title=?, description=?, priority=?, status=?, owner=?, target_date=?, start_date=?, progress=?, linked_repo=?, linked_issue=?, jira_key=?, kind=?, updated_at=?
         WHERE id=? AND project_id=?`,
      )
      .run(
        sanitizeText(input.title, 120),
        sanitizeMarkdownSource(input.description ?? "", 4000),
        priority,
        status,
        sanitizeText(input.owner ?? "", 60) || null,
        input.targetDate ?? null,
        input.startDate ?? null,
        Math.max(0, Math.min(100, Number(input.progress ?? 0))),
        sanitizeText(input.linkedRepo ?? "", 80) || null,
        sanitizeText(input.linkedIssue ?? "", 40) || null,
        sanitizeText(input.jiraKey ?? "", 40) || null,
        input.kind === "idea" ? "idea" : "feature",
        now,
        input.id,
        projectId,
      );
    return input.id;
  }
  const id = randomBytes(8).toString("hex");
  getDb()
    .prepare(
      `INSERT INTO project_features(id, project_id, title, description, priority, status, owner, target_date, start_date, progress, linked_repo, linked_issue, jira_key, kind, votes, created_by, created_at, updated_at)
       VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
    )
    .run(
      id,
      projectId,
      sanitizeText(input.title, 120),
      sanitizeMarkdownSource(input.description ?? "", 4000),
      priority,
      status,
      sanitizeText(input.owner ?? "", 60) || null,
      input.targetDate ?? null,
      input.startDate ?? now,
      Math.max(0, Math.min(100, Number(input.progress ?? (status === "shipped" ? 100 : status === "in_progress" ? 50 : 0)))),
      sanitizeText(input.linkedRepo ?? "", 80) || null,
      sanitizeText(input.linkedIssue ?? "", 40) || null,
      sanitizeText(input.jiraKey ?? "", 40) || null,
      input.kind === "idea" ? "idea" : "feature",
      requireUserId(),
      now,
      now,
    );
  return id;
}

export function voteFeature(projectId: string, featureId: string) {
  if (!memberRole(projectId)) throw new Error("forbidden");
  const feature = getDb().prepare("SELECT id FROM project_features WHERE id = ? AND project_id = ?").get(featureId, projectId);
  if (!feature) throw new Error("not_found");
  const userId = requireUserId();
  const existing = getDb().prepare("SELECT feature_id FROM project_votes WHERE feature_id = ? AND user_id = ?").get(featureId, userId);
  if (existing) return;
  getDb().prepare("INSERT INTO project_votes(feature_id, user_id) VALUES(?, ?)").run(featureId, userId);
  getDb().prepare("UPDATE project_features SET votes = votes + 1 WHERE id = ?").run(featureId);
}

export async function maybeCreateRemoteTicket(input: {
  optIn: boolean;
  title: string;
  description: string;
  repo?: string;
  jira?: boolean;
  fetchImpl?: typeof fetch;
}) {
  if (!input.optIn) return { created: false as const };
  const fetchImpl = input.fetchImpl ?? fetch;
  if (input.repo && getGithubTokenForUser()) {
    const login = getGithubLoginForUser();
    if (!login) return { created: false as const, error: "GitHub login missing" };
    const response = await fetchImpl(`${githubApiBase()}/repos/${login}/${input.repo}/issues`, {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${getGithubTokenForUser()}`,
        "Content-Type": "application/json",
        "User-Agent": "overwatch-dashboard",
      },
      body: JSON.stringify({ title: input.title, body: input.description }),
    });
    if (!response.ok) return { created: false as const, error: "GitHub token cannot create issues. Local feature was saved." };
    const json = (await response.json()) as { number?: number };
    return { created: true as const, issue: json.number ? String(json.number) : null };
  }
  const jira = getJiraAuth();
  if (input.jira && jira) {
    const auth = Buffer.from(`${jira.email}:${jira.token}`).toString("base64");
    const response = await fetchImpl(`${jira.base}/rest/api/3/issue`, {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        fields: {
          project: { key: "OW" },
          summary: input.title,
          issuetype: { name: "Task" },
        },
      }),
    });
    if (!response.ok) return { created: false as const, error: "Jira token cannot create issues. Local feature was saved." };
    const json = (await response.json()) as { key?: string };
    return { created: true as const, issue: json.key ?? null };
  }
  return { created: false as const, error: "No write-capable token is configured." };
}

export async function loadProjectCards(rows: ProjectRow[]) {
  const [snapshot, pipelines, roadmap] = await Promise.all([fetchGithubSnapshot(), fetchPipelines(), fetchRoadmap()]);
  return mapPool(rows, 8, (row) => projectCard(row, { snapshot, pipelines, roadmap }));
}

export async function projectCard(
  row: ProjectRow,
  preloaded?: {
    snapshot: Awaited<ReturnType<typeof fetchGithubSnapshot>>;
    pipelines: Awaited<ReturnType<typeof fetchPipelines>>;
    roadmap: Awaited<ReturnType<typeof fetchRoadmap>>;
  },
) {
  const snapshot = preloaded?.snapshot ?? (await fetchGithubSnapshot());
  const pipelines = preloaded?.pipelines ?? (await fetchPipelines());
  const roadmap = preloaded?.roadmap ?? (await fetchRoadmap());
  const repos = JSON.parse(row.repos_json) as string[];
  const repoCards = snapshot.repos.filter((repo) => repos.includes(repo.name));
  const alerts = snapshot.security.filter((alert) => repos.includes(alert.repo)).length;
  const items = roadmap.items.filter((item) => item.repo && repos.includes(item.repo));
  const features = listFeatures(row.id);
  const featureDone = features.filter((feature) => String(feature.status) === "shipped").length;
  const done = items.filter((item) => item.status === "shipped").length;
  const roadmapDone = features.length
    ? Math.round((featureDone / features.length) * 100)
    : items.length
      ? Math.round((done / items.length) * 100)
      : 0;
  const next = roadmap.milestones.find((milestone) => repos.includes(milestone.repo));
  const release = repoCards[0] ? await fetchLatestRelease(repoCards[0].fullName) : null;
  const health = repoCards.some((repo) => repo.status === "needs_attention")
    ? "needs_attention"
    : repoCards.some((repo) => repo.status === "at_risk") || alerts
      ? "at_risk"
      : "healthy";
  const healthReasons = repoCards.flatMap((repo) => repo.healthReasons.map((reason) => `${repo.name}: ${reason}`));
  const ciRun = pipelines.runs.find((run) => repos.includes(run.repo)) ?? snapshot.ci.find((run) => repos.includes(run.repo));
  return {
    id: row.id,
    name: row.name,
    source: row.source,
    health,
    healthReasons,
    syncedAt: snapshot.syncedAt ?? snapshot.fetchedAt,
    version: release,
    roadmapDone,
    nextMilestone: next?.dueOn ?? null,
    openBugs: alerts,
    ciStatus: ciRun?.conclusion ?? ciRun?.status ?? "unknown",
    repos,
  };
}

export async function projectDetail(id: string) {
  const role = memberRole(id);
  if (!role) return null;
  const row = getProject(id);
  if (!row) return null;
  const card = await projectCard(row);
  const snapshot = await fetchGithubSnapshot();
  const pipelines = await fetchPipelines();
  const repos = JSON.parse(row.repos_json) as string[];
  const features = listFeatures(id).map((feature) => ({
    id: String(feature.id),
    title: String(feature.title),
    description: String(feature.description ?? ""),
    descriptionHtml: renderSafeMarkdown(String(feature.description ?? "")),
    priority: String(feature.priority ?? "medium"),
    status: String(feature.status ?? "potential"),
    owner: feature.owner ? String(feature.owner) : null,
    target_date: feature.target_date ? String(feature.target_date) : null,
    start_date: feature.start_date ? String(feature.start_date) : null,
    progress: Number(feature.progress ?? 0),
    linked_repo: feature.linked_repo ? String(feature.linked_repo) : null,
    kind: String(feature.kind ?? "feature"),
    votes: Number(feature.votes ?? 0),
  }));
  return {
    ...card,
    role,
    description: row.description,
    descriptionHtml: renderSafeMarkdown(row.description),
    owners: JSON.parse(row.owners_json),
    links: JSON.parse(row.links_json),
    environments: JSON.parse(row.environments_json),
    features: features.filter((feature) => String(feature.kind) !== "idea"),
    ideas: features.filter((feature) => String(feature.kind) === "idea"),
    activity: snapshot.activity.filter((item) => !item.repo || repos.includes(item.repo)).slice(0, 12),
    metrics: {
      openPrs: snapshot.pulls.filter((pull) => repos.includes(pull.repo)).length,
      failedRuns: pipelines.runs.filter((run) => repos.includes(run.repo) && run.conclusion === "failure").length,
      alerts: snapshot.security.filter((alert) => repos.includes(alert.repo)).length,
      passRate: pipelines.passRate,
    },
    pipeline: pipelines.runs.filter((run) => repos.includes(run.repo)).slice(0, 4),
  };
}
