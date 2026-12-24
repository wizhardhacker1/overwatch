"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChatPanel } from "@/components/ChatPanel";
import { EmptyState, HelpLink } from "@/components/HelpLink";
import { Sparkline } from "@/components/Sparkline";
import { statusDot, useDashboard } from "@/components/useDashboard";

export default function OverviewPage() {
  const { data, error } = useDashboard<any>();
  const [ops, setOps] = useState<any>(null);
  useEffect(() => {
    fetch("/api/ops", { credentials: "same-origin" })
      .then((res) => res.json())
      .then(setOps)
      .catch(() => setOps(null));
  }, []);
  if (error) return <p className="banner">Unable to load dashboard.</p>;
  if (!data) return <p className="muted">Loading live snapshot…</p>;

  return (
    <>
      <div className="topbar">
        <div>
          <p className="kicker">SINGLE PANE</p>
          <h2>Are we on track?</h2>
          <p className="muted">{data.source === "sample" ? "Sample data — connect GitHub, Bitbucket, or Jira in the wizard" : data.bot.subtitle}</p>
        </div>
        <HelpLink anchor="overview" />
      </div>
      {data.source === "sample" ? (
        <EmptyState title="Sample data is showing." next="Open the setup wizard and connect GitHub to replace these numbers with live delivery metrics." />
      ) : null}
      <section className="grid-stats">
        <Kpi href="/delivery" label="DEPLOY / DAY" value={ops?.dora?.deploymentFrequency ?? "—"} />
        <Kpi href="/delivery" label="LEAD TIME H" value={ops?.dora?.leadTimeHours ?? "—"} />
        <Kpi href="/quality" label="BUG RATIO" value={ops?.quality?.bugRatio != null ? `${ops.quality.bugRatio}%` : "—"} />
        <Kpi href="/sprint" label="SPRINT" value={ops?.sprint?.progress != null ? `${ops.sprint.progress}%` : "—"} />
      </section>
      <section className="panel">
        <div className="kicker">BOTTLENECK ALERTS</div>
        {(ops?.alerts ?? []).length === 0 ? <p className="muted">No bottleneck alerts in the current snapshot.</p> : null}
        {(ops?.alerts ?? []).map((alert: any) => (
          <div className="row" key={alert.id}>
            <Link href={alert.href}>{alert.title}</Link>
            <span className={`dot ${alert.severity === "bad" ? "bad" : "warn"}`} />
          </div>
        ))}
      </section>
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

function Kpi({ href, label, value }: { href: string; label: string; value: string | number }) {
  return (
    <Link href={href} className="panel">
      <div className="kicker">{label}</div>
      <div className="value">{value}</div>
    </Link>
  );
}
