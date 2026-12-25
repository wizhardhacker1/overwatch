"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Gantt } from "@/components/Gantt";

const COLUMNS = [
  ["potential", "Potential"],
  ["planned", "Planned"],
  ["in_progress", "In progress"],
  ["shipped", "Shipped"],
] as const;

export default function RoadmapPage() {
  const [data, setData] = useState<any>(null);
  const [title, setTitle] = useState("");

  async function load() {
    const response = await fetch("/api/roadmap", { credentials: "same-origin" });
    if (response.ok) setData(await response.json());
  }

  useEffect(() => {
    load();
  }, []);

  async function addItem(event: React.FormEvent) {
    event.preventDefault();
    await fetch("/api/roadmap", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title, status: "potential" }),
    });
    setTitle("");
    await load();
  }

  if (!data) return <p className="muted">Loading roadmap…</p>;

  return (
    <>
      <p className="kicker">ROADMAP AND FEATURES</p>
      <h2>Program board</h2>
      <p className="muted">
        Project-scoped features live in <Link href="/projects">Projects</Link>. This board keeps the cross-project view.
      </p>
      {data.source === "sample" ? <div className="banner">Sample roadmap plus any local items you add. GitHub text is rendered as plain text.</div> : null}
      <section className="panel">
        <div className="kicker">MILESTONES</div>
        {data.milestones.map((milestone: any) => (
          <div key={milestone.id} className="milestone">
            <div className="row">
              <div>
                {milestone.title}
                <div className="dim">{milestone.repo}</div>
              </div>
              <div className="mono">{milestone.progress}%</div>
            </div>
            <div className="progress"><span style={{ width: `${milestone.progress}%` }} /></div>
          </div>
        ))}
      </section>
      <section className="board">
        {COLUMNS.map(([status, label]) => (
          <article className="panel" key={status}>
            <div className="kicker">{label}</div>
            {data.items.filter((item: any) => item.status === status).map((item: any) => (
              <div className="card" key={item.id}>
                <div>{item.title}</div>
                <div className="dim">{item.source}{item.repo ? ` · ${item.repo}` : ""}</div>
              </div>
            ))}
          </article>
        ))}
      </section>
      <section className="panel">
        <div className="kicker">GANTT TIMELINE</div>
        <Gantt items={data.items} />
      </section>
      <form className="panel" onSubmit={addItem}>
        <div className="kicker">LOCAL BACKLOG</div>
        <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Potential feature" />
        <button className="primary" type="submit" style={{ marginTop: 8 }}>
          Add local item
        </button>
      </form>
    </>
  );
}
