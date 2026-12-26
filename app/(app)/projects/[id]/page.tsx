"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { BarChart, Gauge, Sparkline } from "@/components/charts";
import { Gantt } from "@/components/Gantt";

export default function ProjectDetailPage() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [analysis, setAnalysis] = useState<any>(null);
  const [analysisMessage, setAnalysisMessage] = useState("");
  const [addedTitles, setAddedTitles] = useState<string[]>([]);
  const [roadmapMessage, setRoadmapMessage] = useState("");
  const [form, setForm] = useState({
    title: "",
    description: "",
    priority: "medium",
    status: "planned",
    owner: "",
    targetDate: "",
    linkedRepo: "",
    linkedIssue: "",
    jiraKey: "",
    createRemote: false,
    kind: "feature",
  });

  async function load() {
    const response = await fetch(`/api/projects/${params.id}`, { credentials: "same-origin" });
    if (!response.ok) {
      setError("Project not found.");
      return;
    }
    setData(await response.json());
  }

  useEffect(() => {
    load().catch(() => setError("Unable to load project."));
    fetch(`/api/projects/${params.id}/readme-analysis`, { credentials: "same-origin" })
      .then((res) => res.json())
      .then((json) => setAnalysis(json.analysis ?? null))
      .catch(() => undefined);
  }, [params.id]);

  async function analyze(force: boolean) {
    setAnalysisMessage(force ? "Re-analyzing…" : "Analyzing project…");
    const response = await fetch(`/api/projects/${params.id}/readme-analysis`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ force }),
    });
    const json = await response.json();
    if (!response.ok) {
      setAnalysisMessage(json.error ?? "Analysis failed.");
      return;
    }
    setAnalysis(json.analysis);
    setAnalysisMessage(json.analysis?.cached ? "Loaded cached analysis." : "Analysis saved.");
  }

  async function addSuggestion(item: { title: string; rationale: string; priority: string }) {
    setRoadmapMessage("");
    const response = await fetch(`/api/projects/${params.id}/features`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: item.title, description: item.rationale, priority: item.priority, status: "potential", kind: "feature" }),
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) {
      setRoadmapMessage(json.error ? `Could not add to roadmap: ${json.error}` : "Could not add to roadmap.");
      return;
    }
    setAddedTitles((current) => (current.includes(item.title) ? current : [...current, item.title]));
    setRoadmapMessage(`Added "${item.title}" to this project's roadmap.`);
    await load();
  }

  async function addFeature(event: React.FormEvent) {
    event.preventDefault();
    await fetch(`/api/projects/${params.id}/features`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(form),
    });
    setForm({ ...form, title: "", description: "" });
    await load();
  }

  async function vote(id: string) {
    await fetch(`/api/projects/${params.id}/features`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "vote", id }),
    });
    await load();
  }

  async function reschedule(id: string, startDate: string, endDate: string) {
    const feature = [...(data.features ?? []), ...(data.ideas ?? [])].find((item: any) => item.id === id);
    if (!feature) return;
    await fetch(`/api/projects/${params.id}/features`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...feature, id, title: feature.title, startDate, targetDate: endDate }),
    });
    await load();
  }

  if (error) return <p className="banner">{error}</p>;
  if (!data) return <p className="muted">Loading project…</p>;
  const shipped = (data.features ?? []).filter((item: any) => item.status === "shipped");
  const upcoming = (data.features ?? []).filter((item: any) => item.status !== "shipped");

  return (
    <>
      <p className="kicker">PROJECT</p>
      <h2>{data.name}</h2>
      <nav className="project-tabs" aria-label="Project">
        <Link href={`/projects/${data.id}`} className="active" aria-current="page">Overview</Link>
        <Link href={`/projects/${data.id}/roadmap`}>Roadmap</Link>
      </nav>
      <section className="panel">
        <div className="kicker">PROJECT ANALYSIS</div>
        <p className="muted">Runs only when you click. Results are AI-generated from the project repository and cached by commit.</p>
        <button className="primary" type="button" onClick={() => analyze(false)}>Analyze project</button>
        {analysis ? (
          <button className="ghost" type="button" style={{ marginLeft: 8 }} onClick={() => analyze(true)}>Re-analyze</button>
        ) : null}
        {analysisMessage ? <p className="muted">{analysisMessage}</p> : null}
        {roadmapMessage ? <p className="muted">{roadmapMessage}</p> : null}
        {analysis ? (
          <>
            <p className="dim">Cached {analysis.cachedAt} · {analysis.repo}</p>
            <p>{analysis.analysis.appType} · {analysis.analysis.industry}</p>
            <div className="kicker">CURRENT FEATURES · AI-GENERATED</div>
            {(analysis.analysis.features ?? []).map((item: any) => (
              <div className="card" key={item.title}>
                <div>{item.title}</div>
                <div className="muted">{item.summary}</div>
              </div>
            ))}
            <div className="kicker">SUGGESTED FEATURES · AI-GENERATED</div>
            {(analysis.analysis.suggestions ?? []).map((item: any) => (
              <div className="row" key={item.title}>
                <div>
                  <div>{item.title}</div>
                  <div className="muted">{item.rationale} · {item.priority}</div>
                </div>
                <button
                  className="ghost"
                  type="button"
                  disabled={addedTitles.includes(item.title) || (data.features ?? []).some((feature: any) => feature.title === item.title)}
                  onClick={() => addSuggestion(item)}
                >
                  {addedTitles.includes(item.title) || (data.features ?? []).some((feature: any) => feature.title === item.title) ? "Added" : "Add to roadmap"}
                </button>
              </div>
            ))}
          </>
        ) : null}
      </section>
      <section className="panel">
        <div className="kicker">OVERVIEW</div>
        <div className="safe-md" dangerouslySetInnerHTML={{ __html: data.descriptionHtml || "<p>No description.</p>" }} />
        <div className="muted">Repos: {(data.repos ?? []).join(", ") || "none"}</div>
        <div className="muted">Owners: {(data.owners ?? []).join(", ")}</div>
        <div className="muted">Environments: {(data.environments ?? []).join(", ")}</div>
        <div className="muted">Links: {(data.links ?? []).join(", ") || "none"}</div>
      </section>
      <section className="grid-stats">
        <article className="panel"><div className="kicker">HEALTH</div><div className="value">{data.health}</div>{(data.healthReasons ?? []).map((reason: string) => <div className="muted" key={reason}>{reason}</div>)}</article>
        <article className="panel"><div className="kicker">VERSION</div><div className="value">{data.version ?? "n/a"}</div></article>
        <article className="panel"><div className="kicker">OPEN PRS</div><div className="value">{data.metrics.openPrs}</div><Sparkline values={[1, data.metrics.openPrs, data.metrics.failedRuns + 1]} tone="white" /></article>
        <article className="panel"><div className="kicker">CI PASS</div><Gauge value={data.metrics.passRate ?? 0} label="PASS" tone="green" /></article>
      </section>
      <section className="layout-balance">
        <div className="panel">
          <div className="kicker">CURRENT FEATURES</div>
          {shipped.map((item: any) => (
            <div className="card" key={item.id}>
              <div>{item.title}</div>
              <div className="safe-md" dangerouslySetInnerHTML={{ __html: item.descriptionHtml }} />
            </div>
          ))}
        </div>
        <div className="panel">
          <div className="kicker">UPCOMING FEATURES</div>
          {upcoming.map((item: any) => (
            <div className="card" key={item.id}>
              <div>{item.title} · {item.status} · {item.progress}%</div>
              <div className="dim">{item.owner ?? "unassigned"} · {item.target_date ?? "no date"}</div>
            </div>
          ))}
        </div>
      </section>
      {data.role === "owner" || data.role === "editor" ? (
        <form className="panel" onSubmit={addFeature}>
          <div className="kicker">ADD FEATURE</div>
          <input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Title" />
          <textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Description (markdown)" />
          <select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="critical">Critical</option>
          </select>
          <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
            <option value="potential">Idea</option>
            <option value="planned">Planned</option>
            <option value="in_progress">In progress</option>
            <option value="shipped">Shipped</option>
          </select>
          <input value={form.owner} onChange={(event) => setForm({ ...form, owner: event.target.value })} placeholder="Owner" />
          <input type="date" value={form.targetDate} onChange={(event) => setForm({ ...form, targetDate: event.target.value })} />
          <input value={form.linkedRepo} onChange={(event) => setForm({ ...form, linkedRepo: event.target.value })} placeholder="Linked repo" />
          <input value={form.linkedIssue} onChange={(event) => setForm({ ...form, linkedIssue: event.target.value })} placeholder="GitHub issue" />
          <input value={form.jiraKey} onChange={(event) => setForm({ ...form, jiraKey: event.target.value })} placeholder="Jira key" />
          <label className="check-row muted">
            <input type="checkbox" checked={form.kind === "idea"} onChange={(event) => setForm({ ...form, kind: event.target.checked ? "idea" : "feature" })} /> Idea / backlog
          </label>
          <label className="check-row muted">
            <input type="checkbox" checked={form.createRemote} onChange={(event) => setForm({ ...form, createRemote: event.target.checked })} /> Create GitHub issue or Jira ticket if the token allows
          </label>
          <button className="primary" type="submit">Add feature</button>
        </form>
      ) : null}
      <section className="panel">
        <div className="kicker">TIMELINE</div>
        <Gantt
          items={[...(data.features ?? []), ...(data.ideas ?? [])].map((item: any) => ({
            id: item.id,
            title: item.title,
            status: item.status,
            startDate: item.start_date,
            endDate: item.target_date,
            local: true,
          }))}
          onReschedule={data.role === "viewer" ? undefined : reschedule}
        />
      </section>
      <section className="panel">
        <div className="kicker">ACTIVITY</div>
        {(data.activity ?? []).map((item: any) => (
          <div className="row" key={item.id}><span>{item.title}</span><span className="dim">{item.repo}</span></div>
        ))}
      </section>
      <section className="panel">
        <div className="kicker">SCOPED METRICS</div>
        <BarChart values={[data.metrics.openPrs, data.metrics.failedRuns, data.metrics.alerts]} labels={["PRs", "Fails", "Bugs"]} tone="white" />
      </section>
      <section className="panel">
        <div className="kicker">IDEAS BACKLOG</div>
        {(data.ideas ?? []).map((item: any) => (
          <div className="row" key={item.id}>
            <span>{item.title} · {item.votes} votes</span>
            <button className="ghost" type="button" onClick={() => vote(item.id)}>Vote</button>
          </div>
        ))}
      </section>
    </>
  );
}
