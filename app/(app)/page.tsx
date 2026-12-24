"use client";

import { ChatPanel } from "@/components/ChatPanel";
import { Sparkline } from "@/components/Sparkline";
import { statusDot, useDashboard } from "@/components/useDashboard";

export default function OverviewPage() {
  const { data, error } = useDashboard<any>();
  if (error) return <p className="banner">Unable to load dashboard.</p>;
  if (!data) return <p className="muted">Loading live snapshot…</p>;

  return (
    <>
      <div className="topbar">
        <div>
          <h2>
            {data.bot.name}: {data.bot.status} · {data.bot.tasksRunning} tasks
          </h2>
          <p className="muted">{data.source === "sample" ? "Sample data — connect a GitHub token in the wizard for live reads" : data.bot.subtitle}</p>
        </div>
        <div className="muted">{data.source === "sample" ? "Sample data" : "Live GitHub data"}</div>
      </div>
      {data.source === "sample" ? <div className="banner">No GitHub token is saved for this account, so this view is labeled sample data.</div> : null}
      <section className="grid-stats">
        <Stat label="Repos" value={data.stats.repoCount} spark={data.stats.sparkRepos} />
        <Stat label="Open PRs" value={data.stats.openPrs} spark={data.stats.sparkPrs} />
        <Stat label="CI Passing" value={data.stats.ciPassRate == null ? "n/a" : `${data.stats.ciPassRate}%`} spark={data.stats.sparkCi} />
        <Stat label="Security Alerts" value={data.stats.securityAlerts} spark={data.stats.sparkAlerts} />
      </section>
      <section className="layout-2">
        <div className="panel">
          <h3>Live Activity</h3>
          {data.activity.map((item: any) => (
            <div className="activity-item" key={item.id}>
              <div>
                <div>{item.title}</div>
                <div className="dim">{item.detail}</div>
              </div>
              <div className="dim">{new Date(item.at).toLocaleTimeString()}</div>
            </div>
          ))}
        </div>
        <ChatPanel assistantName={data.branding.assistantName} />
      </section>
      <section>
        <h3>Repo Health Overview</h3>
        <div className="repo-grid">
          {data.repos.slice(0, 6).map((repo: any) => (
            <article className="panel" key={repo.fullName}>
              <div>
                <span className={`dot ${statusDot(repo.status)}`} />
                {repo.name}
              </div>
              <div className="muted">
                {repo.defaultBranch} · {repo.language ?? "n/a"}
              </div>
              <div className="dim">{repo.status.replace("_", " ")}</div>
              <Sparkline values={repo.activity7d} />
            </article>
          ))}
        </div>
      </section>
    </>
  );
}

function Stat({ label, value, spark }: { label: string; value: string | number; spark: number[] }) {
  return (
    <article className="panel stat">
      <div className="label">{label}</div>
      <div className="value">{value}</div>
      <Sparkline values={spark} />
    </article>
  );
}
