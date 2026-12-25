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
      <p className="kicker">PROJECT ROADMAP</p>
      <h2>{data.project.name}</h2>
      <p className="muted">
        <Link href={`/projects/${params.id}`}>Back to project</Link> · <Link href="/roadmap">All roadmaps</Link>
      </p>
      <DataSourceBadge source={data.source} error={data.error} />
      {data.source === "sample" ? <div className="banner">Sample roadmap data for this project.</div> : null}
      {data.source === "error" ? <div className="banner">{data.error ?? "Live roadmap data failed."}</div> : null}
      <RoadmapBoard milestones={data.milestones ?? []} items={data.items ?? []} />
    </>
  );
}
