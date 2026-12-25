"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { RoadmapBoard } from "@/components/RoadmapBoard";
import { DataSourceBadge } from "@/components/HelpLink";

export default function ProjectRoadmapPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [apps, setApps] = useState<Array<{ id: string; name: string }>>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/projects/${params.id}/roadmap`, { credentials: "same-origin" })
      .then(async (res) => {
        if (!res.ok) throw new Error("not_found");
        setData(await res.json());
      })
      .catch(() => setError("Project roadmap not found."));
    fetch("/api/projects", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : { projects: [] }))
      .then((payload) =>
        setApps((payload.projects ?? []).map((project: { id: string; name: string }) => ({ id: project.id, name: project.name }))),
      )
      .catch(() => setApps([]));
  }, [params.id]);

  if (error) return <p className="banner">{error}</p>;
  if (!data) return <p className="muted">Loading project roadmap…</p>;
  return (
    <>
      <nav className="breadcrumbs" aria-label="Breadcrumb">
        <Link href="/projects">Projects</Link>
        <span>/</span>
        <Link href={`/projects/${params.id}`}>{data.project.name}</Link>
        <span>/</span>
        <span aria-current="page">Roadmap</span>
      </nav>
      <div className="roadmap-toolbar">
        <div>
          <p className="kicker">PROJECT ROADMAP</p>
          <h2>{data.project.name}</h2>
        </div>
        <label className="app-switcher">
          App
          <select
            aria-label="Switch app roadmap"
            value={params.id}
            onChange={(event) => router.push(`/projects/${event.target.value}/roadmap`)}
          >
            {apps.some((app) => app.id === params.id) ? null : <option value={params.id}>{data.project.name}</option>}
            {apps.map((app) => (
              <option key={app.id} value={app.id}>
                {app.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <nav className="project-tabs" aria-label="Project">
        <Link href={`/projects/${params.id}`}>Overview</Link>
        <Link href={`/projects/${params.id}/roadmap`} className="active" aria-current="page">Roadmap</Link>
      </nav>
      <DataSourceBadge source={data.source} error={data.error} />
      {data.source === "sample" ? <div className="banner">Sample roadmap data for this project.</div> : null}
      {data.source === "error" ? <div className="banner">{data.error ?? "Live roadmap data failed."}</div> : null}
      <RoadmapBoard milestones={data.milestones ?? []} items={data.items ?? []} />
    </>
  );
}
