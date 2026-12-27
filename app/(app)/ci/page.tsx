"use client";

import { useEffect, useState } from "react";
import { Sparkline } from "@/components/charts";
import { CicdControl } from "@/components/CicdControl";
import { DataSourceBadge } from "@/components/HelpLink";

export default function CiPage() {
  const [data, setData] = useState<any>(null);
  const [audit, setAudit] = useState<any>(null);
  const [assistText, setAssistText] = useState("");
  const [yamlRequest, setYamlRequest] = useState("");
  const [logs, setLogs] = useState("");
  const [selected, setSelected] = useState<any>(null);
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState("Overview");

  async function load() {
    const response = await fetch("/api/pipeline", { credentials: "same-origin" });
    if (!response.ok) {
      setLoadError("Unable to load pipeline telemetry.");
      return;
    }
    setData(await response.json());
    const capabilities = await fetch("/api/pipeline/capabilities", { credentials: "same-origin" });
    if (capabilities.ok) setAudit(await capabilities.json());
  }

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!data) return;
    const timer = setInterval(load, data.pollMs ?? 60_000);
    return () => clearInterval(timer);
  }, [data?.pollMs]);

  async function assist(kind: "troubleshoot" | "yaml", run?: any) {
    setAssistText(kind === "yaml" ? "Drafting workflow…" : "Reading failure logs…");
    const jobId = run?.stages?.find((stage: any) => stage.status === "failed")?.jobId ?? run?.stages?.[0]?.jobId;
    const response = await fetch("/api/pipeline/capabilities", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(kind === "yaml" ? { kind, request: yamlRequest } : { kind, repo: run?.repo, jobId }),
    });
    const json = await response.json();
    setAssistText(response.ok ? json.text : json.error ?? "Helper failed.");
  }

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
  const bottlenecks = data.runs
    .flatMap((run: any) => run.stages ?? [])
    .filter((stage: any) => stage.elapsedMs != null)
    .map((stage: any) => ({ name: stage.name, ms: Number(stage.elapsedMs) }))
    .sort((a: { ms: number }, b: { ms: number }) => b.ms - a.ms)
    .slice(0, 6);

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
      <CicdControl tab={tab} onTab={setTab} dora={audit?.dora ?? null} bottlenecks={bottlenecks} />
      {tab === "Security" || tab === "Overview" ? (
      <section className="panel">
        <div className="kicker">CI/CD CAPABILITIES</div>
        <p className="muted">Detected from repository workflow files. Missing means the inspected YAML does not show that practice.</p>
        {tab === "Overview" ? null : audit?.dora ? (
          <p className="muted">
            {audit.source === "sample" ? "Sample DORA" : "DORA"} · deploy {audit.dora.deploymentFrequency ?? "n/a"}/day · lead {audit.dora.leadTimeHours ?? "n/a"}h · change fail {audit.dora.changeFailureRate ?? "n/a"}% · MTTR {audit.dora.mttrHours ?? "n/a"}h
          </p>
        ) : null}
        <table>
          <thead>
            <tr><th>Capability</th><th>Status</th><th>Evidence</th></tr>
          </thead>
          <tbody>
            {(audit?.capabilities ?? []).map((row: any) => (
              <tr key={row.id}>
                <td>{row.name}</td>
                <td>{row.status}</td>
                <td className="muted">{row.evidence}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {tab === "Security" && assistText ? <pre className="log-view">{assistText}</pre> : null}
      </section>
      ) : null}
      {tab === "Assist" ? (
        <section className="panel">
          <div className="kicker">ON-CLICK AI HELPER</div>
          <textarea value={yamlRequest} onChange={(event) => setYamlRequest(event.target.value)} placeholder="Describe a workflow to draft" />
          <button className="ghost" type="button" onClick={() => assist("yaml")}>Draft workflow YAML</button>
          {selected ? <button className="ghost" type="button" onClick={() => assist("troubleshoot", selected)}>Troubleshoot selected failure</button> : null}
          {assistText ? <pre className="log-view">{assistText}</pre> : null}
        </section>
      ) : null}
      {tab === "Overview" ? (
      <>
      <section className="grid-stats">
        <article className="panel">
          <div className="kicker">PASS RATE TREND</div>
          <Sparkline values={passSeries.length ? passSeries : [0]} tone="green" compare />
        </article>
        <article className="panel">
          <div className="kicker">DURATION TREND (S)</div>
          <Sparkline values={durations.length ? durations : [0]} tone="amber" />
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
      ) : null}
    </>
  );
}
