"use client";

import { useEffect, useState } from "react";
import { BarChart, RingProgress, Sparkline } from "@/components/charts";
import { HelpLink } from "@/components/HelpLink";

export default function SprintPage() {
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    fetch("/api/ops", { credentials: "same-origin" }).then((res) => res.json()).then(setData);
  }, []);
  if (!data) return <p className="muted">Loading sprint…</p>;
  const s = data.sprint;
  return (
    <>
      <p className="kicker">SPRINT PROGRESS</p>
      <h2>{s.name}</h2>
      <HelpLink anchor="sprint" />
      <p className="muted">Source: {s.source === "jira" ? "Jira" : "GitHub milestones / Projects fallback"}</p>
      <section className="grid-stats">
        <article className="panel"><div className="kicker">COMMITTED</div><div className="value">{s.committed}</div></article>
        <article className="panel"><div className="kicker">COMPLETED</div><div className="value">{s.completed}</div></article>
        <article className="panel"><div className="kicker">PROGRESS</div><div className="value">{s.progress}%</div></article>
        <article className="panel"><div className="kicker">AT RISK</div><div className="value">{s.atRisk ? "YES" : "NO"}</div></article>
      </section>
      <section className="panel">
        <div className="kicker">BURNDOWN</div>
        <Sparkline values={s.burndown?.length ? s.burndown : [s.committed, s.committed - s.completed]} tone="amber" />
        <RingProgress value={s.progress} tone="green" />
      </section>
      <section className="panel">
        <div className="kicker">WORK SPLIT</div>
        <div className="row"><span>Bugs</span><span className="mono">{s.split?.bug ?? 0}</span></div>
        <div className="row"><span>Features</span><span className="mono">{s.split?.feature ?? 0}</span></div>
        <div className="row"><span>Tech debt</span><span className="mono">{s.split?.debt ?? 0}</span></div>
        <BarChart values={[s.split?.bug ?? 0, s.split?.feature ?? 0, s.split?.debt ?? 0]} labels={["Bugs", "Feat", "Debt"]} tone="amber" />
      </section>
    </>
  );
}
