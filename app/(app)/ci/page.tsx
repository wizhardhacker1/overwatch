"use client";

import { useDashboard } from "@/components/useDashboard";

export default function CiPage() {
  const { data } = useDashboard<any>();
  if (!data) return <p className="muted">Loading workflow runs…</p>;
  return (
    <>
      <h2>CI/CD</h2>
      <p className="muted">Pass rate {data.stats.ciPassRate == null ? "n/a" : `${data.stats.ciPassRate}%`}</p>
      <div className="panel">
        {data.ci.map((run: any) => (
          <div className="row" key={run.id}>
            <div>
              <div>
                {run.repo} · {run.name}
              </div>
              <div className="dim">
                {run.headBranch} · {run.actor}
              </div>
            </div>
            <div className={run.conclusion === "failure" ? "muted" : ""}>{run.conclusion ?? run.status}</div>
          </div>
        ))}
      </div>
    </>
  );
}
