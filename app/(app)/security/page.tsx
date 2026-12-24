"use client";

import { useDashboard } from "@/components/useDashboard";

export default function SecurityPage() {
  const { data } = useDashboard<any>();
  if (!data) return <p className="muted">Loading alerts…</p>;
  return (
    <>
      <h2>Security</h2>
      <div className="panel">
        {data.security.length === 0 ? <p className="muted">No open alerts in the current snapshot.</p> : null}
        {data.security.map((alert: any) => (
          <div className="row" key={alert.id}>
            <div>
              <div>
                {alert.repo} · {alert.kind}
              </div>
              <div className="dim">{alert.title}</div>
            </div>
            <div className="muted">{alert.severity}</div>
          </div>
        ))}
      </div>
    </>
  );
}
