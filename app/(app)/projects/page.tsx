"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { RingProgress } from "@/components/charts";
import { statusDot } from "@/components/useDashboard";
import { DataSourceBadge } from "@/components/HelpLink";

export default function ProjectsPage() {
  const [data, setData] = useState<any>(null);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [analyzing, setAnalyzing] = useState(false);

  async function load() {
    const response = await fetch("/api/projects", { credentials: "same-origin" });
    if (!response.ok) throw new Error("projects");
    setData(await response.json());
  }

  useEffect(() => {
    load().catch(() => setMessage("Unable to load projects."));
  }, []);

  async function addProject(event: React.FormEvent) {
    event.preventDefault();
    const response = await fetch("/api/projects", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name }),
    });
    setMessage(response.ok ? "Project added." : "Could not add project.");
    setName("");
    await load();
  }

  async function analyzeAll() {
    setAnalyzing(true);
    const projects = data?.projects ?? [];
    for (const project of projects) {
      setMessage(`Analyzing ${project.name}…`);
      const response = await fetch(`/api/projects/${project.id}/readme-analysis`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ force: false }),
      });
      if (!response.ok) {
        const json = await response.json();
        setMessage(`${project.name}: ${json.error ?? "analysis failed"}`);
        setAnalyzing(false);
        return;
      }
    }
    setMessage("Analyze all finished. Cached projects were skipped.");
    setAnalyzing(false);
  }

  if (!data) return <p className={message ? "banner" : "muted"}>{message || "Loading projects…"}</p>;
  return (
    <>
      <p className="kicker">APPLICATION PORTFOLIO</p>
      <h2>Projects</h2>
      <DataSourceBadge source={data.source} error={data.error} />
      {data.source === "error" ? <div className="banner">{data.error}</div> : null}
      <p className="muted">Discovered from GitHub, Bitbucket, and Jira, plus projects you add. Open a card for features, timeline, and scoped metrics.</p>
      {message ? <p className="banner">{message}</p> : null}
      <button className="primary" type="button" disabled={analyzing} onClick={() => analyzeAll()}>
        {analyzing ? "Analyzing…" : "Analyze all"}
      </button>
      <div className="project-grid">
        {(data.projects ?? []).map((project: any) => (
          <Link className="panel" href={`/projects/${project.id}`} key={project.id}>
            <div>
              <span className={`dot ${statusDot(project.health)}`} />
              {project.name}
            </div>
            <div className="muted">Version {project.version ?? "none"}</div>
            <div className="project-card-progress">
              <span>Roadmap {project.roadmapDone}%</span>
              <RingProgress value={project.roadmapDone} tone={project.roadmapDone >= 70 ? "green" : "amber"} />
            </div>
            <div className="dim">Next milestone {project.nextMilestone ? project.nextMilestone.slice(0, 10) : "n/a"}</div>
            <div className="dim">Open bugs {project.openBugs} · CI {project.ciStatus}</div>
          </Link>
        ))}
      </div>
      <form className="panel" onSubmit={addProject}>
        <div className="kicker">ADD PROJECT</div>
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Project name" />
        <button className="primary" type="submit" style={{ marginTop: 8 }}>
          Add project
        </button>
      </form>
    </>
  );
}
