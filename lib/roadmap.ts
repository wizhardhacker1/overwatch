import { sanitizeText, truncateTitle } from "./safe";

export type RoadmapStatus = "potential" | "planned" | "in_progress" | "shipped";

export type RoadmapItem = {
  id: string;
  title: string;
  status: RoadmapStatus;
  source: "milestone" | "issue" | "pull" | "project" | "local";
  repo: string | null;
  progress: number | null;
  startDate: string | null;
  endDate: string | null;
  htmlUrl: string | null;
  labels: string[];
};

export type MilestoneProgress = {
  id: string;
  title: string;
  repo: string;
  open: number;
  closed: number;
  progress: number;
  dueOn: string | null;
  htmlUrl: string | null;
};

export const DEFAULT_LABEL_MAP: Record<string, RoadmapStatus> = {
  idea: "potential",
  enhancement: "potential",
  roadmap: "planned",
  planned: "planned",
  "in-progress": "in_progress",
  "in progress": "in_progress",
  shipped: "shipped",
  done: "shipped",
};

export function milestoneProgress(open: number, closed: number): number {
  const total = Math.max(0, open) + Math.max(0, closed);
  if (total === 0) return 0;
  return Math.round((Math.max(0, closed) / total) * 100);
}

export function mapMilestone(raw: {
  number?: number;
  title?: string;
  open_issues?: number;
  closed_issues?: number;
  due_on?: string | null;
  html_url?: string;
}, repo: string): MilestoneProgress {
  const open = Number(raw.open_issues ?? 0);
  const closed = Number(raw.closed_issues ?? 0);
  return {
    id: `${repo}-${raw.number ?? 0}`,
    title: truncateTitle(raw.title, 80) || "Milestone",
    repo,
    open,
    closed,
    progress: milestoneProgress(open, closed),
    dueOn: raw.due_on ?? null,
    htmlUrl: raw.html_url ?? null,
  };
}

export function statusFromLabels(labels: string[], labelMap = DEFAULT_LABEL_MAP): RoadmapStatus | null {
  for (const label of labels) {
    const mapped = labelMap[label.toLowerCase()];
    if (mapped) return mapped;
  }
  return null;
}

export function mapIssueToRoadmap(raw: {
  id?: number;
  number?: number;
  title?: string;
  state?: string;
  html_url?: string;
  created_at?: string;
  closed_at?: string | null;
  pull_request?: unknown;
  labels?: Array<string | { name?: string }>;
}, repo: string, labelMap = DEFAULT_LABEL_MAP): RoadmapItem | null {
  const labels = (raw.labels ?? []).map((label) => (typeof label === "string" ? label : label.name ?? "")).filter(Boolean);
  const mapped = statusFromLabels(labels, labelMap);
  if (!mapped && raw.state !== "closed") return null;
  const status: RoadmapStatus = raw.state === "closed" ? "shipped" : mapped ?? "potential";
  return {
    id: `${repo}-${raw.number ?? raw.id ?? 0}`,
    title: truncateTitle(raw.title, 100) || "Untitled",
    status,
    source: raw.pull_request ? "pull" : "issue",
    repo,
    progress: status === "shipped" ? 100 : status === "in_progress" ? 50 : 0,
    startDate: raw.created_at ?? null,
    endDate: raw.closed_at ?? null,
    htmlUrl: raw.html_url ?? null,
    labels: labels.map((label) => sanitizeText(label, 40)),
  };
}

export function ganttRange(items: Array<{ startDate: string | null; endDate: string | null }>): { start: number; end: number } {
  const stamps = items.flatMap((item) => [item.startDate, item.endDate]).filter(Boolean).map((value) => Date.parse(String(value)));
  if (!stamps.length) {
    const now = Date.now();
    return { start: now - 14 * 86_400_000, end: now + 14 * 86_400_000 };
  }
  return { start: Math.min(...stamps), end: Math.max(...stamps, Date.now()) };
}

export function ganttBar(item: { startDate: string | null; endDate: string | null }, range: { start: number; end: number }) {
  const span = Math.max(1, range.end - range.start);
  const start = item.startDate ? Date.parse(item.startDate) : range.start;
  const end = item.endDate ? Date.parse(item.endDate) : Date.now();
  const left = Math.max(0, Math.min(100, ((start - range.start) / span) * 100));
  const width = Math.max(2, Math.min(100 - left, ((Math.max(end, start) - start) / span) * 100));
  return { left, width };
}
