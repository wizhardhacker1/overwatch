"use client";

import { useEffect, useState } from "react";
import { HelpLink } from "@/components/HelpLink";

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
        <article className="panel"><div className="kicker">PIPELINE PASS</div><div className="value">{data.health.pipelinePassRate ?? "N/A"}%</div></article>
        <article className="panel"><div className="kicker">PROBES</div><div className="value">{data.health.probes.length}</div></article>
        <article className="panel"><div className="kicker">INCIDENTS</div><div className="value">{data.health.incidents.length}</div></article>
        <article className="panel"><div className="kicker">MTTR H</div><div className="value">{data.dora.mttrHours ?? "N/A"}</div></article>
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
