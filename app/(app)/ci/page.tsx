"use client";

import { useEffect, useState } from "react";
import { Sparkline } from "@/components/charts";
import { DataSourceBadge } from "@/components/HelpLink";

export default function CiPage() {
  const [data, setData] = useState<any>(null);
  const [logs, setLogs] = useState("");
  const [selected, setSelected] = useState<any>(null);
  const [loadError, setLoadError] = useState("");

  async function load() {
    const response = await fetch("/api/pipeline", { credentials: "same-origin" });
    if (!response.ok) {
      setLoadError("Unable to load pipeline telemetry.");
      return;
    }
    setData(await response.json());
  }

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!data) return;
    const timer = setInterval(load, data.pollMs ?? 60_000);
    return () => clearInterval(timer);
  }, [data?.pollMs]);

  async function openLogs(run: any) {
    setSelected(run);
    const jobId = run.stages.find((stage: any) => stage.status === "failed")?.jobId ?? run.stages[0]?.jobId;
    if (!jobId) {
      setLogs("No job id available for this run.");
      return;
    }
    const response = await fetch(`/api/pipeline?repo=${encodeURIComponent(run.repo)}&jobId=${jobId}`, { credentials: "same-origin" });
    const json = await response.json();
    setLogs(json.logs ?? json.error ?? "Logs unavailable");
  }

  if (loadError) return <p className="banner">{loadError}</p>;
  if (!data) return <p className="muted">Loading pipeline telemetry…</p>;
  if (data.source === "error") {
    return (
      <>
        <DataSourceBadge source="error" error={data.error} />
        <div className="banner">{data.error ?? "Live pipeline data failed."}</div>
      </>
    );
  }
  const durations = data.runs.map((run: any) => Math.round((run.durationMs ?? 0) / 1000));
  const passSeries = data.runs.map((run: any) => (run.conclusion === "success" ? 1 : 0));

  return (
    <>
      <div className="topbar">
        <div>
          <p className="kicker">CI/CD PIPELINE</p>
          <h2>Mission timeline</h2>
        </div>
        <div className="readout">
          PASS RATE <strong>{data.passRate == null ? "N/A" : `${data.passRate}%`}</strong>
          <span className="dim"> · POLL {Math.round((data.pollMs ?? 0) / 1000)}S</span>
        </div>
      </div>
      <DataSourceBadge source={data.source} error={data.error} />
      {data.source === "sample" ? <div className="banner">Sample pipeline telemetry. Connect GitHub for live workflow jobs and steps.</div> : null}
      <section className="grid-stats">
        <article className="panel">
          <div className="kicker">PASS RATE TREND</div>
          <Sparkline values={passSeries.length ? passSeries : [0]} tone="green" />
        </article>
        <article className="panel">
          <div className="kicker">DURATION TREND (S)</div>
          <Sparkline values={durations.length ? durations : [0]} tone="cyan" />
        </article>
        <article className="panel">
          <div className="kicker">ACTIVE RUNS</div>
          <div className="value mono">{data.runs.filter((run: any) => run.status !== "completed").length}</div>
        </article>
        <article className="panel">
          <div className="kicker">RATE LIMIT</div>
          <div className="value mono">{data.rateLimit?.remaining ?? "N/A"}</div>
        </article>
      </section>
      <section className="panel">
        <div className="kicker">RUN HISTORY</div>
        <div className="history-strip">
          {data.runs.map((run: any) => (
            <button key={run.id} className={`history-pip ${run.conclusion ?? run.status}`} type="button" onClick={() => openLogs(run)}>
              {run.repo}
            </button>
          ))}
        </div>
      </section>
      {data.runs.map((run: any) => (
        <section className="panel" key={run.id}>
          <div className="row">
            <div>
              <div className="kicker">{run.product ?? "UNGROUPED"} · {run.repo}</div>
              <div>{run.name}</div>
            </div>
            <div className="mono">{run.conclusion ?? run.status}</div>
          </div>
          <div className="pipeline">
            {run.stages.map((stage: any, index: number) => (
              <div key={stage.id} className={`stage ${stage.status} ${stage.status === "running" ? "active" : ""}`}>
                <div className="kicker">{String(index + 1).padStart(2, "0")}</div>
                <div>{stage.name}</div>
                <div className="mono dim">
                  {stage.status}
                  {stage.elapsedMs != null ? ` · ${Math.round(stage.elapsedMs / 1000)}s` : ""}
                  {stage.typicalMs != null ? ` / ${Math.round(stage.typicalMs / 1000)}s` : ""}
                </div>
                {stage.status === "running" ? <div className="progress"><span style={{ width: `${stage.progress ?? 10}%` }} /></div> : null}
              </div>
            ))}
          </div>
          {run.failingStep ? (
            <p className="banner">
              Failure drill-down: {run.failingJob} / {run.failingStep}{" "}
              <button className="ghost" type="button" onClick={() => openLogs(run)}>
                View logs
              </button>
            </p>
          ) : null}
        </section>
      ))}
      {selected ? (
        <section className="panel">
          <div className="kicker">READ-ONLY LOGS · {selected.repo}</div>
          <pre className="log-view">{logs}</pre>
        </section>
      ) : null}
    </>
  );
}
