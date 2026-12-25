"use client";

import { useEffect, useState } from "react";
import { HelpLink } from "@/components/HelpLink";
import { BarChart, DonutChart } from "@/components/charts";

export default function QualityPage() {
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    fetch("/api/ops", { credentials: "same-origin" }).then((res) => res.json()).then(setData);
  }, []);
  if (!data) return <p className="muted">Loading quality…</p>;
  const q = data.quality;
  return (
    <>
      <p className="kicker">CODE QUALITY</p>
      <h2>Coverage, alerts, and review</h2>
      <HelpLink anchor="quality" />
      {data.source === "sample" ? <div className="banner">Sample quality data. Coverage stays not configured until a report is uploaded.</div> : null}
      <section className="grid-stats">
        <article className="panel"><div className="kicker">COVERAGE</div><div className="value">{q.coverage ?? q.coverageStatus}</div></article>
        <article className="panel"><div className="kicker">OPEN BUGS</div><div className="value">{q.bugsOpen}</div></article>
        <article className="panel"><div className="kicker">BUG RATIO</div><div className="value">{q.bugRatio}%</div></article>
        <article className="panel"><div className="kicker">REVIEW COVERAGE</div><div className="value">{q.reviewCoverage ?? "N/A"}%</div></article>
      </section>
      <section className="panel">
        <div className="kicker">ALERTS BY SEVERITY</div>
        <div className="row"><span>Critical</span><span className="mono">{q.alerts.critical}</span></div>
        <div className="row"><span>High</span><span className="mono">{q.alerts.high}</span></div>
        <div className="row"><span>Medium</span><span className="mono">{q.alerts.medium}</span></div>
        <div className="row"><span>Low</span><span className="mono">{q.alerts.low}</span></div>
      </section>
      <section className="panel">
        <div className="kicker">PR SIZE DISTRIBUTION</div>
        <BarChart values={Object.values(q.prSizes).map((value) => Number(value))} labels={Object.keys(q.prSizes).map((key) => key.toUpperCase())} tone="magenta" />
        <DonutChart
          slices={[
            { label: "High", value: q.alerts.high, tone: "red" },
            { label: "Medium", value: q.alerts.medium, tone: "amber" },
            { label: "Low", value: q.alerts.low, tone: "white" },
          ]}
        />
      </section>
    </>
  );
}
