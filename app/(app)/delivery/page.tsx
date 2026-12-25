"use client";

import { useEffect, useState } from "react";
import { BarChart, Sparkline } from "@/components/charts";
import { DataSourceBadge, HelpLink } from "@/components/HelpLink";

export default function DeliveryPage() {
  const [data, setData] = useState<any>(null);
  const [days, setDays] = useState(14);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/ops", { credentials: "same-origin" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Delivery request failed.");
        setData(await res.json());
      })
      .catch(() => setError("Unable to load delivery metrics."));
  }, []);
  if (error) return <p className="banner">{error}</p>;
  if (!data) return <p className="muted">Loading delivery metrics…</p>;
  if (data.source === "error" || !data.dora) {
    return (
      <>
        <DataSourceBadge source="error" error={data.error} />
        <div className="banner">{data.error ?? "Live delivery data failed."}</div>
      </>
    );
  }
  const d = data.dora;
  return (
    <>
      <p className="kicker">DELIVERY METRICS</p>
      <h2>DORA and cycle time</h2>
      <HelpLink anchor="delivery" />
      <label className="muted">
        Date range
        <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
          <option value={7}>7 days</option>
          <option value={14}>14 days</option>
          <option value={30}>30 days</option>
        </select>
      </label>
      <DataSourceBadge source={data.source} error={data.error} />
      {data.source === "sample" ? <div className="banner">Sample delivery metrics for the last {days} days.</div> : null}
      <section className="grid-stats">
        <Kpi label="DEPLOY FREQUENCY / DAY" value={d.deploymentFrequency} />
        <Kpi label="LEAD TIME HOURS" value={d.leadTimeHours ?? "N/A"} />
        <Kpi label="CHANGE FAIL %" value={d.changeFailureRate ?? "N/A"} />
        <Kpi label="MTTR HOURS" value={d.mttrHours ?? "N/A"} />
      </section>
      <section className="panel">
        <div className="kicker">PR CYCLE TIME</div>
        <div className="grid-stats">
          <Kpi label="CODING" value={d.cycle.codingHours ?? "N/A"} />
          <Kpi label="PICKUP" value={d.cycle.pickupHours ?? "N/A"} />
          <Kpi label="REVIEW" value={d.cycle.reviewHours ?? "N/A"} />
          <Kpi label="MERGE" value={d.cycle.mergeHours ?? "N/A"} />
        </div>
        <div className="chart-frame">
          <Sparkline values={[d.deploymentFrequency, d.leadTimeHours ?? 0, d.changeFailureRate ?? 0, d.mttrHours ?? 0]} tone="white" />
        </div>
        <div className="chart-frame">
        <BarChart
          values={[d.cycle.codingHours ?? 0, d.cycle.pickupHours ?? 0, d.cycle.reviewHours ?? 0, d.cycle.mergeHours ?? 0]}
          labels={["Code", "Pickup", "Review", "Merge"]}
          tone="violet"
        />
        </div>
      </section>
    </>
  );
}

function Kpi({ label, value }: { label: string; value: string | number }) {
  return (
    <article className="panel">
      <div className="kicker">{label}</div>
      <div className="value">{value}</div>
    </article>
  );
}
