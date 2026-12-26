import { matchBotForActor } from "./registry";
import { safeHttpUrl, sanitizeText, truncateTitle } from "./safe";
import type { ActivityItem, AgentActivity, AlertItem, CiRun, PullItem, RepoHealth, RepoHealthStatus } from "./types";

export type GhRepo = {
  name?: string;
  full_name?: string;
  private?: boolean;
  language?: string | null;
  default_branch?: string;
  html_url?: string;
  pushed_at?: string | null;
  updated_at?: string | null;
};

export type GhPull = {
  id?: number;
  number?: number;
  title?: string;
  html_url?: string;
  created_at?: string;
  updated_at?: string;
  closed_at?: string | null;
  merged_at?: string | null;
  state?: string;
  draft?: boolean;
  user?: { login?: string } | null;
  head?: { ref?: string } | null;
  base?: { repo?: { name?: string; full_name?: string } } | null;
};

export type GhRun = {
  id?: number;
  name?: string;
  status?: string;
  conclusion?: string | null;
  html_url?: string;
  created_at?: string;
  head_branch?: string;
  actor?: { login?: string } | null;
  repository?: { name?: string } | null;
};

export type GhAlert = {
  number?: number;
  state?: string;
  html_url?: string;
  created_at?: string;
  security_advisory?: { summary?: string; severity?: string } | null;
  rule?: { description?: string; security_severity_level?: string } | null;
  dependency?: { package?: { name?: string } } | null;
};

export function mapRepo(raw: GhRepo, extras?: Partial<RepoHealth>): RepoHealth {
  const name = sanitizeText(raw.name, 100) || "unknown";
  const openPrs = extras?.openPrs ?? 0;
  const failedRuns = extras?.failedRuns ?? 0;
  const alerts = extras?.alerts ?? 0;
  const openIssues = extras?.openIssues ?? 0;
  const healthReasons = extras?.healthReasons ?? healthReasonsFor({ openPrs, failedRuns, alerts, openIssues, stalePrs: 0, latestFailed: failedRuns > 0 });
  return {
    name,
    fullName: sanitizeText(raw.full_name, 140) || name,
    private: Boolean(raw.private),
    language: raw.language ? sanitizeText(raw.language, 40) : null,
    defaultBranch: sanitizeText(raw.default_branch, 80) || "main",
    htmlUrl: safeHttpUrl(raw.html_url) ?? "",
    pushedAt: raw.pushed_at ?? raw.updated_at ?? null,
    openPrs,
    openIssues,
    failedRuns,
    alerts,
    status: extras?.status ?? healthStatus({ openPrs, alerts, openIssues, stalePrs: 0, latestFailed: failedRuns > 0 }),
    healthReasons,
    links: extras?.links ?? [],
    activity7d: extras?.activity7d ?? [0, 0, 0, 0, 0, 0, 0],
  };
}

export function isOpenPull(raw: GhPull): boolean {
  if (raw.merged_at || raw.closed_at) return false;
  if (raw.state && raw.state !== "open") return false;
  return true;
}

export function healthReasonsFor(input: {
  openPrs: number;
  failedRuns: number;
  alerts: number;
  openIssues: number;
  stalePrs: number;
  latestFailed: boolean;
  latestRunName?: string | null;
  prNumbers?: number[];
}): string[] {
  const reasons: string[] = [];
  if (input.latestFailed) reasons.push(`Latest default-branch CI run failed${input.latestRunName ? `: ${input.latestRunName}` : ""}`);
  if (input.alerts > 0) reasons.push(`${input.alerts} open security alert${input.alerts === 1 ? "" : "s"}`);
  if (input.stalePrs > 0) reasons.push(`${input.stalePrs} stale open pull request${input.stalePrs === 1 ? "" : "s"}`);
  else if (input.openPrs > 0) reasons.push(`${input.openPrs} open pull request${input.openPrs === 1 ? "" : "s"}${input.prNumbers?.length ? `: ${input.prNumbers.map((n) => `#${n}`).join(", ")}` : ""}`);
  if (input.openIssues > 0) reasons.push(`${input.openIssues} open issue${input.openIssues === 1 ? "" : "s"}`);
  return reasons;
}

export function healthStatus(input: {
  openPrs: number;
  alerts: number;
  openIssues: number;
  stalePrs: number;
  latestFailed: boolean;
}): RepoHealthStatus {
  if (input.latestFailed || input.alerts >= 3 || input.stalePrs > 0) return "needs_attention";
  if (input.openPrs > 0 || input.alerts > 0 || input.openIssues > 0) return "at_risk";
  return "healthy";
}

export function mapPull(raw: GhPull, repoFallback = ""): PullItem {
  const author = sanitizeText(raw.user?.login, 80) || "unknown";
  const repo = sanitizeText(raw.base?.repo?.name, 100) || repoFallback;
  const branch = raw.head?.ref ?? "";
  return {
    id: Number(raw.id ?? raw.number ?? 0),
    number: Number(raw.number ?? 0),
    title: truncateTitle(raw.title, 120),
    repo,
    state: raw.state === "closed" || raw.merged_at || raw.closed_at ? "closed" : "open",
    author,
    htmlUrl: safeHttpUrl(raw.html_url) ?? "",
    createdAt: raw.created_at ?? new Date().toISOString(),
    updatedAt: raw.updated_at ?? raw.created_at ?? new Date().toISOString(),
    draft: Boolean(raw.draft),
    bot: Boolean(matchBotForActor(author, branch)),
  };
}

export function mapRun(raw: GhRun, repoFallback = ""): CiRun {
  return {
    id: Number(raw.id ?? 0),
    repo: sanitizeText(raw.repository?.name, 100) || repoFallback,
    name: truncateTitle(raw.name, 80) || "workflow",
    status: sanitizeText(raw.status, 40) || "unknown",
    conclusion: raw.conclusion ? sanitizeText(raw.conclusion, 40) : null,
    htmlUrl: safeHttpUrl(raw.html_url) ?? "",
    createdAt: raw.created_at ?? new Date().toISOString(),
    headBranch: sanitizeText(raw.head_branch, 80),
    actor: sanitizeText(raw.actor?.login, 80),
  };
}

export function mapDependabotAlert(raw: GhAlert, repo: string): AlertItem {
  const pkg = sanitizeText(raw.dependency?.package?.name, 80);
  const summary = sanitizeText(raw.security_advisory?.summary, 160) || (pkg ? `Dependency alert in ${pkg}` : "Dependabot alert");
  return {
    id: `dep-${repo}-${raw.number ?? 0}`,
    repo,
    kind: "dependabot",
    severity: sanitizeText(raw.security_advisory?.severity, 20) || "unknown",
    title: summary,
    htmlUrl: safeHttpUrl(raw.html_url) ?? "",
    state: sanitizeText(raw.state, 20) || "open",
    createdAt: raw.created_at ?? new Date().toISOString(),
  };
}

export function mapCodeScanningAlert(raw: GhAlert, repo: string): AlertItem {
  return {
    id: `scan-${repo}-${raw.number ?? 0}`,
    repo,
    kind: "code_scanning",
    severity: sanitizeText(raw.rule?.security_severity_level, 20) || "unknown",
    title: sanitizeText(raw.rule?.description, 160) || "Code scanning alert",
    htmlUrl: safeHttpUrl(raw.html_url) ?? "",
    state: sanitizeText(raw.state, 20) || "open",
    createdAt: raw.created_at ?? new Date().toISOString(),
  };
}

export function ciPassRate(runs: CiRun[]): number | null {
  const done = runs.filter((run) => run.conclusion);
  if (done.length === 0) return null;
  const passed = done.filter((run) => run.conclusion === "success").length;
  return Math.round((passed / done.length) * 100);
}

export function buildActivity(input: {
  pulls: PullItem[];
  runs: CiRun[];
  alerts: AlertItem[];
  extra?: ActivityItem[];
}): ActivityItem[] {
  const items: ActivityItem[] = [];
  for (const pull of input.pulls.slice(0, 12)) {
    items.push({
      id: `pr-${pull.repo}-${pull.number}`,
      kind: "pr",
      title: `${pull.author} opened PR #${pull.number} on ${pull.repo}`,
      detail: pull.title,
      repo: pull.repo,
      actor: pull.author,
      at: pull.createdAt,
      href: pull.htmlUrl || null,
    });
  }
  for (const run of input.runs.slice(0, 12)) {
    const passed = run.conclusion === "success";
    items.push({
      id: `ci-${run.id}`,
      kind: "ci",
      title: passed ? `Build passed: ${run.repo}` : `Build ${run.conclusion ?? run.status}: ${run.repo}`,
      detail: run.name,
      repo: run.repo,
      actor: run.actor || null,
      at: run.createdAt,
      href: run.htmlUrl || null,
    });
  }
  for (const alert of input.alerts.slice(0, 8)) {
    items.push({
      id: alert.id,
      kind: "security",
      title: `Alert on ${alert.repo}`,
      detail: alert.title,
      repo: alert.repo,
      actor: null,
      at: alert.createdAt,
      href: alert.htmlUrl || null,
    });
  }
  if (input.extra) items.push(...input.extra);
  return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 30);
}

export function buildAgentActivity(pulls: PullItem[], runs: CiRun[]): AgentActivity[] {
  const map = new Map<string, AgentActivity>();
  const touch = (actor: string, at: string) => {
    const bot = matchBotForActor(actor);
    const key = bot?.name ?? actor;
    const current = map.get(key) ?? {
      actor: key,
      kind: bot ? "bot" : "automation",
      prs: 0,
      commits: 0,
      branches: [],
      lastAt: null,
    };
    if (!current.lastAt || Date.parse(at) > Date.parse(current.lastAt)) current.lastAt = at;
    map.set(key, current);
    return current;
  };

  for (const pull of pulls) {
    if (!pull.bot && !matchBotForActor(pull.author)) continue;
    const row = touch(pull.author, pull.updatedAt);
    row.prs += 1;
  }
  for (const run of runs) {
    if (!matchBotForActor(run.actor, run.headBranch) && !run.headBranch.startsWith("cursor/")) continue;
    const row = touch(run.actor || "automation", run.createdAt);
    row.commits += 1;
    if (run.headBranch && !row.branches.includes(run.headBranch)) row.branches.push(run.headBranch);
  }
  return [...map.values()].sort((a, b) => Date.parse(b.lastAt ?? "0") - Date.parse(a.lastAt ?? "0"));
}

export function sparkFromDates(dates: Array<string | null | undefined>, days = 7): number[] {
  const buckets = Array.from({ length: days }, () => 0);
  const now = Date.now();
  for (const value of dates) {
    if (!value) continue;
    const age = Math.floor((now - Date.parse(value)) / 86_400_000);
    if (age >= 0 && age < days) buckets[days - 1 - age] += 1;
  }
  return buckets;
}
