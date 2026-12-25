"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { RoadmapBoard } from "@/components/RoadmapBoard";
import { DataSourceBadge } from "@/components/HelpLink";

export default function ProjectRoadmapPage() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/projects/${params.id}/roadmap`, { credentials: "same-origin" })
      .then(async (res) => {
        if (!res.ok) throw new Error("not_found");
        setData(await res.json());
      })
      .catch(() => setError("Project roadmap not found."));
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
      <p className="kicker">PROJECT ROADMAP</p>
      <h2>{data.project.name}</h2>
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
