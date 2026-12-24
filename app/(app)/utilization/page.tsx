"use client";

import { useEffect, useState } from "react";
import { Sparkline } from "@/components/Sparkline";

export default function UtilizationPage() {
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    fetch("/api/utilization", { credentials: "same-origin" })
      .then((res) => res.json())
      .then(setData)
      .catch(() => setData({ error: true }));
  }, []);

  if (!data) return <p className="muted">Loading utilization…</p>;
  if (data.error) return <p className="banner">Unable to load utilization.</p>;

  const daily = (data.usage.daily ?? []).map((row: any) => Number(row.tokens) || 0);
  return (
    <>
      <h2>Utilization</h2>
      <p className="banner">{data.usage.billingLabel}</p>
      <section className="grid-stats">
        <article className="panel stat">
          <div className="label">Dashboard tokens</div>
          <div className="value">{data.usage.totals.totalTokens}</div>
        </article>
        <article className="panel stat">
          <div className="label">Chat requests</div>
          <div className="value">{data.usage.totals.requests}</div>
        </article>
        <article className="panel stat">
          <div className="label">Cache hits</div>
          <div className="value">{data.usage.totals.cachedHits}</div>
        </article>
        <article className="panel stat">
          <div className="label">GitHub rate remaining</div>
          <div className="value">{data.usage.githubRateLimit.remaining ?? "n/a"}</div>
        </article>
      </section>
      <section className="panel">
        <h3>Dashboard LLM tokens by day</h3>
        <Sparkline values={daily.length ? daily : [0, 0, 0, 0, 0, 0, 0]} />
      </section>
      <section className="panel">
        <h3>Bot-reported usage</h3>
        {(data.usage.botTotals ?? []).length === 0 ? <p className="muted">No approved bot usage reported yet.</p> : null}
        {(data.usage.botTotals ?? []).map((row: any) => (
          <div className="row" key={row.bot_id}>
            <div>{row.bot_id}</div>
            <div className="muted">
              {row.tokens} tokens · {row.requests} requests
              {row.cost_usd != null ? ` · $${Number(row.cost_usd).toFixed(4)}` : ""}
            </div>
          </div>
        ))}
      </section>
    </>
  );
}
