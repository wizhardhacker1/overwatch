import type { DashboardSnapshot } from "./types";

export function sampleSnapshot(owner = "wizhardhacker1"): DashboardSnapshot {
  const now = Date.now();
  const ago = (mins: number) => new Date(now - mins * 60_000).toISOString();
  return {
    source: "sample",
    fetchedAt: new Date().toISOString(),
    syncedAt: new Date().toISOString(),
    cached: false,
    owner,
    bot: {
      name: "Elon",
      status: "online",
      tasksRunning: 2,
      subtitle: "Sample data — connect GitHub in the wizard for live reads",
    },
    stats: {
      repoCount: 6,
      openPrs: 4,
      ciPassRate: 92,
      securityAlerts: 3,
      sparkRepos: [2, 3, 3, 4, 4, 5, 6],
      sparkPrs: [1, 2, 2, 3, 4, 3, 4],
      sparkCi: [80, 85, 88, 90, 91, 93, 92],
      sparkAlerts: [1, 1, 2, 2, 3, 3, 3],
    },
    repos: [
      repo("Nexus-Trader", "TypeScript", "healthy", [2, 3, 2, 4, 3, 5, 4], 1, 0, 0),
      repo("HIVE-SECURITY", "Rust", "healthy", [1, 2, 2, 3, 2, 2, 3], 1, 0, 0),
      repo("findPHI", "Python", "at_risk", [1, 1, 2, 1, 2, 1, 2], 1, 0, 2),
      repo("GROK-UI", "TypeScript", "healthy", [2, 2, 3, 2, 4, 3, 3], 0, 0, 0),
      repo("legacy-auth", "Java", "needs_attention", [0, 1, 0, 1, 0, 0, 1], 1, 1, 1),
      repo("ops-infra", "HCL", "healthy", [1, 1, 1, 2, 1, 2, 2], 0, 0, 0),
    ],
    issues: [],
    pulls: [
      pull(12, "Harden token scopes", "HIVE-SECURITY", "cursoragent", ago(12), true),
      pull(8, "Fix flaky checkout test", "Nexus-Trader", "mochi", ago(40), true),
      pull(21, "Rotate staging certs", "ops-infra", "wizhardhacker1", ago(90), false),
      pull(4, "Patch auth middleware", "legacy-auth", "dr-eggbot", ago(120), true),
    ],
    ci: [
      run(101, "Nexus-Trader", "ci", "success", ago(8), "main", "wizhardhacker1"),
      run(102, "legacy-auth", "ci", "failure", ago(25), "main", "dr-eggbot"),
      run(103, "HIVE-SECURITY", "scan", "success", ago(33), "cursor/audit", "cursoragent"),
      run(104, "GROK-UI", "build", "success", ago(50), "main", "wizhardhacker1"),
    ],
    security: [
      alert("dep-findPHI-1", "findPHI", "dependabot", "high", "Prototype pollution in transitive dependency", ago(15)),
      alert("dep-findPHI-2", "findPHI", "dependabot", "medium", "Outdated XML parser", ago(80)),
      alert("scan-legacy-auth-1", "legacy-auth", "code_scanning", "high", "Hardcoded credential pattern", ago(200)),
    ],
    activity: [
      { id: "a1", kind: "pr", title: "Elon opened PR #12 on HIVE-SECURITY", detail: "Harden token scopes", repo: "HIVE-SECURITY", actor: "cursoragent", at: ago(12), href: null },
      { id: "a2", kind: "ci", title: "Build passed: Nexus-Trader", detail: "ci", repo: "Nexus-Trader", actor: "wizhardhacker1", at: ago(8), href: null },
      { id: "a3", kind: "security", title: "Alert on findPHI", detail: "Prototype pollution in transitive dependency", repo: "findPHI", actor: null, at: ago(15), href: null },
      { id: "a4", kind: "scan", title: "Overwatch refreshed sample snapshot", detail: "No live token configured", repo: null, actor: null, at: ago(7), href: null },
    ],
    agents: [
      { actor: "Elon", kind: "bot", prs: 1, commits: 1, branches: ["cursor/audit"], lastAt: ago(12) },
      { actor: "Mochi", kind: "bot", prs: 1, commits: 0, branches: [], lastAt: ago(40) },
      { actor: "dr eggbot", kind: "bot", prs: 1, commits: 1, branches: ["main"], lastAt: ago(25) },
    ],
    warnings: ["Showing sample data because GITHUB_TOKEN is unset."],
  };
}

function repo(
  name: string,
  language: string,
  status: "healthy" | "at_risk" | "needs_attention",
  activity7d: number[],
  openPrs: number,
  failedRuns: number,
  alerts: number,
) {
  return {
    name,
    fullName: `wizhardhacker1/${name}`,
    private: true,
    language,
    defaultBranch: "main",
    htmlUrl: `https://github.com/wizhardhacker1/${name}`,
    pushedAt: new Date().toISOString(),
    openPrs,
    openIssues: 0,
    failedRuns,
    alerts,
    status,
    healthReasons:
      status === "healthy"
        ? []
        : [
            ...(failedRuns ? ["CI failed"] : []),
            ...(alerts ? [`${alerts} open security alert${alerts === 1 ? "" : "s"}`] : []),
          ],
    links: [],
    activity7d,
  };
}

function pull(number: number, title: string, repoName: string, author: string, createdAt: string, bot: boolean) {
  return {
    id: number,
    number,
    title,
    repo: repoName,
    state: "open",
    author,
    htmlUrl: `https://github.com/wizhardhacker1/${repoName}/pull/${number}`,
    createdAt,
    updatedAt: createdAt,
    draft: false,
    bot,
  };
}

function run(
  id: number,
  repoName: string,
  name: string,
  conclusion: string,
  createdAt: string,
  headBranch: string,
  actor: string,
) {
  return {
    id,
    repo: repoName,
    name,
    status: "completed",
    conclusion,
    htmlUrl: `https://github.com/wizhardhacker1/${repoName}/actions/runs/${id}`,
    createdAt,
    headBranch,
    actor,
  };
}

function alert(
  id: string,
  repoName: string,
  kind: "dependabot" | "code_scanning",
  severity: string,
  title: string,
  createdAt: string,
) {
  return {
    id,
    repo: repoName,
    kind,
    severity,
    title,
    htmlUrl: `https://github.com/wizhardhacker1/${repoName}/security`,
    state: "open",
    createdAt,
  };
}
