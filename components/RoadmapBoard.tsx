"use client";

import { Gantt } from "@/components/Gantt";

const COLUMNS = [
  ["potential", "Potential"],
  ["planned", "Planned"],
  ["in_progress", "In progress"],
  ["shipped", "Shipped"],
] as const;

export function RoadmapBoard({
  milestones,
  items,
}: {
  milestones: Array<{ id: string; title: string; repo?: string; progress: number }>;
  items: Array<{ id: string; title: string; status: string; source?: string; repo?: string | null; startDate?: string | null; endDate?: string | null }>;
}) {
  return (
    <>
      <section className="panel">
        <div className="kicker">MILESTONES</div>
        {milestones.length === 0 ? <p className="muted">No milestones for this view.</p> : null}
        {milestones.map((milestone) => (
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
            {items.filter((item) => item.status === status).map((item) => (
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
        {items.length === 0 ? <p className="muted">No timeline items yet.</p> : <Gantt items={items} />}
      </section>
    </>
  );
}
