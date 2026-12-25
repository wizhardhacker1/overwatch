import { cacheTtlMs } from "./env";
import { cached } from "./cache";
import { currentUser } from "./request-context";
import { getGithubLoginForUser, getGithubTokenForUser } from "./secrets";
import { fetchGithubSnapshot } from "./github";
import { DEFAULT_LABEL_MAP, mapIssueToRoadmap, mapMilestone, type MilestoneProgress, type RoadmapItem } from "./roadmap";
import { sampleRoadmap } from "./sample-pipeline";
import { listRoadmapRows } from "./store";

const GITHUB_API = "https://api.github.com";

async function ghJson(pathname: string, fetchImpl: typeof fetch) {
  const token = getGithubTokenForUser();
  if (!token) throw new Error("no token");
  const response = await fetchImpl(`${GITHUB_API}${pathname}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "overwatch-dashboard",
    },
    cache: "no-store",
  });
  return { ok: response.ok, json: await response.json().catch(() => null) };
}

async function ghGraphql(query: string, fetchImpl: typeof fetch) {
  const token = getGithubTokenForUser();
  if (!token) return null;
  const response = await fetchImpl("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "overwatch-dashboard",
    },
    body: JSON.stringify({ query }),
    cache: "no-store",
  });
  if (!response.ok) return null;
  return response.json().catch(() => null);
}

export async function fetchRoadmap(fetchImpl: typeof fetch = fetch) {
  const local = listRoadmapRows().map(
    (row): RoadmapItem => ({
      id: row.id,
      title: row.title,
      status: (["potential", "planned", "in_progress", "shipped"].includes(row.status) ? row.status : "potential") as RoadmapItem["status"],
      source: "local",
      repo: null,
      progress: row.status === "shipped" ? 100 : row.status === "in_progress" ? 50 : 0,
      startDate: row.start_date,
      endDate: row.end_date,
      htmlUrl: null,
      labels: [],
    }),
  );

  if (!getGithubTokenForUser()) {
    const sample = sampleRoadmap();
    return { source: "sample" as const, milestones: sample.milestones, items: [...local, ...sample.items], projectsAvailable: false };
  }

  const userId = currentUser()?.id ?? "anon";
  try {
    const remote = await cached(`roadmap:${userId}`, cacheTtlMs(), () => loadRemote(fetchImpl));
    return { ...remote, items: [...local, ...remote.items] };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "GitHub roadmap fetch failed.";
    return { source: "error" as const, error: reason, milestones: [], items: local, projectsAvailable: false };
  }
}

async function loadRemote(fetchImpl: typeof fetch) {
  const snapshot = await fetchGithubSnapshot(fetchImpl);
  if (snapshot.source === "error") throw new Error(snapshot.warnings[0] ?? "GitHub roadmap fetch failed.");
  const owner = getGithubLoginForUser() ?? snapshot.owner;
  const milestones: MilestoneProgress[] = [];
  const items: RoadmapItem[] = [];
  for (const repo of snapshot.repos.slice(0, 10)) {
    const full = repo.fullName || `${owner}/${repo.name}`;
    const [ms, issues] = await Promise.all([
      ghJson(`/repos/${full}/milestones?state=all&per_page=20`, fetchImpl),
      ghJson(`/repos/${full}/issues?state=all&per_page=30`, fetchImpl),
    ]);
    if (ms.ok && Array.isArray(ms.json)) {
      milestones.push(...ms.json.map((row) => mapMilestone(row as never, repo.name)));
    }
    if (issues.ok && Array.isArray(issues.json)) {
      for (const issue of issues.json) {
        const mapped = mapIssueToRoadmap(issue as never, repo.name, DEFAULT_LABEL_MAP);
        if (mapped) items.push(mapped);
      }
    }
  }

  let projectsAvailable = false;
  const projects = await ghGraphql(
    `query { viewer { projectsV2(first: 5) { nodes { title items(first: 10) { nodes { id } } } } } }`,
    fetchImpl,
  );
  if (projects && typeof projects === "object" && (projects as { data?: unknown }).data) {
    projectsAvailable = true;
    const nodes =
      ((projects as { data?: { viewer?: { projectsV2?: { nodes?: Array<{ title?: string }> } } } }).data?.viewer?.projectsV2?.nodes ??
        []) as Array<{ title?: string }>;
    for (const node of nodes) {
      items.push({
        id: `project-${node.title ?? "project"}`,
        title: node.title ?? "Project",
        status: "planned",
        source: "project",
        repo: null,
        progress: null,
        startDate: null,
        endDate: null,
        htmlUrl: null,
        labels: ["project"],
      });
    }
  }

  return { source: "live" as const, milestones, items, projectsAvailable };
}
