export type DataSource = "live" | "sample" | "error";

export type RepoHealthStatus = "healthy" | "at_risk" | "needs_attention";

export type RepoHealth = {
  name: string;
  fullName: string;
  private: boolean;
  language: string | null;
  defaultBranch: string;
  htmlUrl: string;
  pushedAt: string | null;
  openPrs: number;
  openIssues: number;
  failedRuns: number;
  alerts: number;
  status: RepoHealthStatus;
  healthReasons: string[];
  links: Array<{ label: string; href: string }>;
  activity7d: number[];
};

export type IssueItem = {
  id: number;
  number: number;
  title: string;
  repo: string;
  htmlUrl: string;
  createdAt: string;
};

export type PullItem = {
  id: number;
  number: number;
  title: string;
  repo: string;
  state: string;
  author: string;
  htmlUrl: string;
  createdAt: string;
  updatedAt: string;
  draft: boolean;
  bot: boolean;
};

export type CiRun = {
  id: number;
  repo: string;
  name: string;
  status: string;
  conclusion: string | null;
  htmlUrl: string;
  createdAt: string;
  headBranch: string;
  actor: string;
};

export type AlertItem = {
  id: string;
  repo: string;
  kind: "dependabot" | "code_scanning";
  severity: string;
  title: string;
  htmlUrl: string;
  state: string;
  createdAt: string;
};

export type ActivityItem = {
  id: string;
  kind: "pr" | "ci" | "security" | "scan" | "merge" | "commit" | "agent" | "webhook";
  title: string;
  detail: string;
  repo: string | null;
  actor: string | null;
  at: string;
  href: string | null;
};

export type AgentActivity = {
  actor: string;
  kind: "bot" | "automation";
  prs: number;
  commits: number;
  branches: string[];
  lastAt: string | null;
};

export type DashboardSnapshot = {
  source: DataSource;
  fetchedAt: string;
  syncedAt: string;
  cached: boolean;
  owner: string;
  bot: {
    name: string;
    status: "online" | "idle" | "unknown";
    tasksRunning: number;
    subtitle: string;
  };
  stats: {
    repoCount: number;
    openPrs: number;
    ciPassRate: number | null;
    securityAlerts: number;
    sparkRepos: number[];
    sparkPrs: number[];
    sparkCi: number[];
    sparkAlerts: number[];
  };
  repos: RepoHealth[];
  pulls: PullItem[];
  issues: IssueItem[];
  ci: CiRun[];
  security: AlertItem[];
  activity: ActivityItem[];
  agents: AgentActivity[];
  warnings: string[];
};

export type ChatRole = "system" | "user" | "assistant";

export type ChatMessage = {
  role: ChatRole;
  content: string;
};

export type LlmProviderId = "xai" | "openai" | "anthropic" | "ollama" | "openai_compatible";

export type TokenUsage = {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  requests: number;
  cachedHits: number;
};
