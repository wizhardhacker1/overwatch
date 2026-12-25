"use client";

import { Sparkline } from "@/components/Sparkline";
import { statusDot, useDashboard } from "@/components/useDashboard";

export default function ReposPage() {
  const { data } = useDashboard<any>();
  if (!data) return <p className="muted">Loading repos…</p>;
  return (
    <>
      <h2>Repos</h2>
      <div className="repo-grid">
        {data.repos.map((repo: any) => (
          <article className="panel" key={repo.fullName}>
            <div>
              <span className={`dot ${statusDot(repo.status)}`} />
              {repo.private ? "Private · " : ""}
              {repo.name}
            </div>
            <div className="muted">
              {repo.language ?? "n/a"} · {repo.defaultBranch}
            </div>
            <div className="dim">
              PRs {repo.openPrs} · fails {repo.failedRuns} · alerts {repo.alerts}
            </div>
            <Sparkline values={repo.activity7d} tone={repo.status === "healthy" ? "green" : repo.status === "at_risk" ? "amber" : "white"} />
          </article>
        ))}
      </div>
    </>
  );
}
