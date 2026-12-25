"use client";

import { useEffect, useState } from "react";
import { HelpLink } from "@/components/HelpLink";
import { Gauge, Sparkline } from "@/components/charts";

export default function HealthPage() {
  const [data, setData] = useState<any>(null);
  const [url, setUrl] = useState("https://example.com");
  const [message, setMessage] = useState("");
  async function load() {
    const response = await fetch("/api/ops", { credentials: "same-origin" });
    setData(await response.json());
  }
  useEffect(() => {
    load();
  }, []);
  async function addProbe(event: React.FormEvent) {
    event.preventDefault();
    const response = await fetch("/api/health/probes", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "probe", url }),
    });
    const json = await response.json();
    setMessage(response.ok ? "Probe saved." : json.error);
    await load();
  }
  if (!data) return <p className="muted">Loading health…</p>;
  return (
    <>
      <p className="kicker">SYSTEM HEALTH</p>
      <h2>Pipelines, probes, incidents</h2>
      <HelpLink anchor="health" />
      <section className="grid-stats">
        <article className="panel"><div className="kicker">PIPELINE PASS</div><Gauge value={data.health.pipelinePassRate ?? 0} label="PASS" tone="green" /><Sparkline values={[80, 85, 88, 90, data.health.pipelinePassRate ?? 0]} tone="green" /></article>
        <article className="panel"><div className="kicker">PROBES</div><div className="value">{data.health.probes.length}</div><Sparkline values={[1, data.health.probes.length, 1]} tone="white" /></article>
        <article className="panel"><div className="kicker">INCIDENTS</div><div className="value">{data.health.incidents.length}</div><Sparkline values={[0, data.health.incidents.length, 1]} tone="amber" /></article>
        <article className="panel"><div className="kicker">MTTR H</div><div className="value">{data.dora.mttrHours ?? "N/A"}</div><Sparkline values={[6, 4, data.dora.mttrHours ?? 0]} tone="violet" /></article>
      </section>
      <section className="panel">
        <div className="kicker">PROBES</div>
        {data.health.probes.map((probe: any) => (
          <div className="row" key={probe.id}><span>{probe.name}</span><span className="dim">{probe.url}</span></div>
        ))}
      </section>
      <section className="panel">
        <div className="kicker">INCIDENTS</div>
        {data.health.incidents.map((incident: any) => (
          <div className="row" key={incident.id}><span>{incident.title}</span><span className="dim">{incident.restoredAt ?? "open"}</span></div>
        ))}
      </section>
      <form className="panel" onSubmit={addProbe}>
        <div className="kicker">ADD HTTPS PROBE</div>
        <input value={url} onChange={(event) => setUrl(event.target.value)} />
        <button className="primary" type="submit" style={{ marginTop: 8 }}>Save probe</button>
        {message ? <p className="banner">{message}</p> : null}
      </form>
    </>
  );
}
