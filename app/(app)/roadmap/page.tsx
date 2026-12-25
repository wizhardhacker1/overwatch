"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { DataSourceBadge } from "@/components/HelpLink";

export default function RoadmapIndexPage() {
  const [projects, setProjects] = useState<any[] | null>(null);
  const [source, setSource] = useState("sample");
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/projects", { credentials: "same-origin" })
      .then((res) => res.json())
      .then((data) => {
        setProjects(data.projects ?? []);
        setSource(data.source ?? "sample");
        setError(data.error ?? "");
      })
      .catch(() => setProjects([]));
  }, []);

  if (!projects) return <p className="muted">Loading roadmap index…</p>;
  return (
    <>
      <p className="kicker">PORTFOLIO ROADMAP</p>
      <h2>Roadmaps by project</h2>
      <DataSourceBadge source={source} error={error} />
      {source === "error" ? <div className="banner">{error}</div> : null}
      <p className="muted">Open a project roadmap for its milestones, features, and timeline.</p>
      {projects.length === 0 ? <p className="banner">No projects yet. Connect GitHub in the setup checklist.</p> : null}
      <div className="project-grid">
        {projects.map((project) => (
          <Link className="panel" key={project.id} href={`/projects/${project.id}/roadmap`}>
            <div className="kicker">{project.source}</div>
            <h3>{project.name}</h3>
            <div className="muted">Roadmap {project.roadmapDone}%</div>
            <div className="dim">Next milestone {project.nextMilestone ? String(project.nextMilestone).slice(0, 10) : "n/a"}</div>
            <div className="muted">Open roadmap</div>
          </Link>
        ))}
      </div>
    </>
  );
}
