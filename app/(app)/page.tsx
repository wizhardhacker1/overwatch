"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChatPanel } from "@/components/ChatPanel";
import { CountUp } from "@/components/CountUp";
import { Gauge, RingProgress, Sparkline } from "@/components/charts";
import { DataSourceBadge, EmptyState, HelpLink } from "@/components/HelpLink";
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
  const countdown = useMemo(() => formatCountdown(ops?.command?.nextMilestone), [ops?.command?.nextMilestone]);
  if (error) return <p className="banner">{error}</p>;
  if (!data) return <p className="muted">Loading live snapshot…</p>;
  const command = ops?.command;

  return (
    <>
      <div className="topbar">
        <div>
          <p className="kicker">FLIGHT DIRECTOR</p>
          <h2>Pipeline health and delivery speed</h2>
          <p className="muted">{data.source === "sample" ? "Sample data — connect GitHub, Bitbucket, or Jira in the wizard" : data.bot.subtitle}</p>
        </div>
        <div>
          <div className="kicker">NEXT MILESTONE</div>
          <div className="countdown">{countdown}</div>
        </div>
        <HelpLink anchor="overview" />
      </div>
      <DataSourceBadge source={data.source} error={data.warnings?.[0]} />
      <section className="panel">
        <div className="kicker">ATTENTION & ISSUES</div>
        <p className="muted">
          Last synced {data.syncedAt ?? data.fetchedAt} · {data.cached ? "cached" : "live"}
        </p>
        {(data.repos ?? []).filter((repo: any) => repo.status !== "healthy" || (repo.healthReasons ?? []).length).length === 0 && (data.issues ?? []).length === 0 ? (
          <p>All clear — no repos need attention</p>
        ) : (
          <>
            {(data.repos ?? [])
              .filter((repo: any) => repo.status !== "healthy" || (repo.healthReasons ?? []).length)
              .map((repo: any) => (
                <article className="card" key={repo.fullName}>
                  <div>
                    <span className={`dot ${statusDot(repo.status)}`} />
                    {repo.name} · {repo.status}
                  </div>
                  {(repo.healthReasons ?? []).map((reason: string) => (
                    <div className="muted" key={reason}>{reason}</div>
                  ))}
                  <div className="dim">
                    PRs {repo.openPrs} · issues {repo.openIssues ?? 0} · alerts {repo.alerts}
                  </div>
                  <div className="stack">
                    {(repo.links ?? []).map((link: { label: string; href: string }) => (
                      <a key={link.href + link.label} href={link.href} target="_blank" rel="noreferrer">{link.label}</a>
                    ))}
                    <a href="/repos">Repo Health</a>
                  </div>
                </article>
              ))}
            {(data.issues ?? []).map((issue: any) => (
              <div className="row" key={`${issue.repo}-${issue.number}`}>
                <span>#{issue.number} {issue.repo} · {issue.title}</span>
                <a href={issue.htmlUrl} target="_blank" rel="noreferrer">Open issue</a>
              </div>
            ))}
          </>
        )}
      </section>
      {data.source === "sample" ? (
        <EmptyState title="Sample data is showing." next="Open the setup wizard and connect GitHub to replace these numbers with live delivery metrics." />
      ) : null}
      {data.source === "error" ? <EmptyState title="Live GitHub data failed." next={data.warnings?.[0] ?? "The saved token could not load live data."} /> : null}
      <section className="layout-balance">
        <div className="panel">
          <div className="kicker">PIPELINE HEALTH</div>
          <div className="grid-metrics">
            {(command?.pipeline ?? []).map((metric: any) => (
              <Metric key={metric.id} metric={metric} />
            ))}
          </div>
        </div>
        <div className="panel">
          <div className="kicker">DELIVERY SPEED</div>
          <div className="grid-metrics">
            {(command?.delivery ?? []).map((metric: any) => (
              <Metric key={metric.id} metric={metric} />
            ))}
          </div>
        </div>
      </section>
      <section className="panel">
        <div className="kicker">QUALITY AND FLOW</div>
        <div className="grid-metrics">
          {(command?.quality ?? []).map((metric: any) => (
            <Metric key={metric.id} metric={metric} />
          ))}
        </div>
      </section>
      <section className="grid-stats">
        <article className="panel">
          <div className="kicker">RELEASE READINESS</div>
          <Gauge value={command?.quality?.find((item: any) => item.id === "ready")?.value ?? 0} label="READY" tone="white" />
        </article>
        <article className="panel">
          <div className="kicker">SPRINT RING</div>
          <RingProgress value={ops?.sprint?.progress ?? 0} tone="green" />
        </article>
        <article className="panel">
          <div className="kicker">CI PASSING</div>
          <CountUp value={data.stats.ciPassRate ?? 0} suffix="%" />
          <Sparkline values={data.stats.sparkCi} tone="green" compare />
        </article>
        <article className="panel">
          <div className="kicker">OPEN PRS</div>
          <CountUp value={data.stats.openPrs} />
          <Sparkline values={data.stats.sparkPrs} tone="magenta" />
        </article>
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
              <Sparkline values={repo.activity7d} tone={repo.status === "healthy" ? "green" : repo.status === "at_risk" ? "amber" : "red"} />
            </article>
          ))}
        </div>
      </section>
    </>
  );
}

function Metric({ metric }: { metric: any }) {
  const delta = metric.delta;
  const improved = metric.higherIsBetter ? (delta ?? 0) >= 0 : (delta ?? 0) <= 0;
  return (
    <article className={`panel metric-card ${metric.tone}`}>
      <div className="kicker">{metric.label}</div>
      <div className="value">
        {metric.value ?? "n/a"}
        {metric.unit}
      </div>
      <div className={`delta ${improved ? "up" : "down"}`}>
        {delta == null ? "no prior" : `${delta > 0 ? "+" : ""}${delta} vs prior`}
      </div>
      <Sparkline values={metric.trend?.length ? metric.trend : [0]} tone={metric.tone === "red" ? "red" : metric.tone === "amber" ? "amber" : metric.tone === "green" ? "green" : metric.tone === "magenta" ? "magenta" : "white"} />
    </article>
  );
}

function formatCountdown(iso?: string | null) {
  if (!iso) return "T- --:--:--";
  const ms = Date.parse(iso) - Date.now();
  if (!Number.isFinite(ms)) return "T- --:--:--";
  const sign = ms >= 0 ? "T-" : "T+";
  const abs = Math.abs(ms);
  const days = Math.floor(abs / 86_400_000);
  const hours = Math.floor((abs % 86_400_000) / 3_600_000);
  const mins = Math.floor((abs % 3_600_000) / 60_000);
  return `${sign} ${days}D ${String(hours).padStart(2, "0")}H ${String(mins).padStart(2, "0")}M`;
}
