"use client";

import { PALETTE } from "@/lib/palette";

export type GanttItem = {
  id: string;
  title: string;
  status: string;
  startDate?: string | null;
  endDate?: string | null;
  local?: boolean;
};

const STATUS_COLOR: Record<string, string> = {
  shipped: PALETTE.green,
  in_progress: PALETTE.white,
  planned: PALETTE.blue,
  potential: PALETTE.violet,
};

export function Gantt({
  items,
  onReschedule,
}: {
  items: GanttItem[];
  onReschedule?: (id: string, startDate: string, endDate: string) => void;
}) {
  const starts = items.map((item) => Date.parse(item.startDate ?? "")).filter((value) => Number.isFinite(value));
  const ends = items.map((item) => Date.parse(item.endDate ?? "")).filter((value) => Number.isFinite(value));
  const rangeStart = Math.min(...(starts.length ? starts : [Date.now() - 86400000]));
  const rangeEnd = Math.max(...(ends.length ? ends : [Date.now()]));
  const span = Math.max(1, rangeEnd - rangeStart);

  return (
    <div className="gantt">
      {items.map((item) => {
        const start = Date.parse(item.startDate ?? "") || rangeStart;
        const end = Date.parse(item.endDate ?? "") || Date.now();
        const left = ((start - rangeStart) / span) * 100;
        const width = Math.max(2, ((Math.max(end, start) - start) / span) * 100);
        const color = STATUS_COLOR[item.status] ?? PALETTE.white;
        return (
          <div className="gantt-row" key={item.id}>
            <div className="gantt-label">{item.title}</div>
            <div
              className="gantt-track"
              onMouseUp={(event) => {
                if (!onReschedule || !item.local) return;
                const rect = (event.currentTarget as HTMLDivElement).getBoundingClientRect();
                const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
                const nextStart = new Date(rangeStart + ratio * span);
                const duration = Math.max(86400000, end - start);
                const nextEnd = new Date(nextStart.getTime() + duration);
                onReschedule(item.id, nextStart.toISOString(), nextEnd.toISOString());
              }}
            >
              <span
                className={`gantt-bar ${item.status}`}
                style={{ left: `${left}%`, width: `${width}%`, background: color }}
                title={`${item.title} · ${item.status}`}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
