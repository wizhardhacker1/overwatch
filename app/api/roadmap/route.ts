import { randomBytes } from "node:crypto";
import { withSessionUser } from "@/lib/auth";
import { fetchRoadmap } from "@/lib/github-roadmap";
import { guardMutation, guardRead } from "@/lib/guard";
import { sanitizeText } from "@/lib/safe";
import { deleteRoadmapRow, getRoadmapRow, upsertRoadmapRow } from "@/lib/store";

const STATUSES = new Set(["potential", "planned", "in_progress", "shipped"]);

export async function GET(request: Request) {
  const gate = await guardRead(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, async () => Response.json(await fetchRoadmap(), { headers: { "cache-control": "no-store" } }));
}

export async function POST(request: Request) {
  const gate = await guardMutation(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, async () => {
    const body = (await request.json().catch(() => null)) as {
      action?: string;
      id?: string;
      title?: string;
      status?: string;
      startDate?: string;
      endDate?: string;
      notes?: string;
    } | null;
    try {
      if (body?.action === "delete" && body.id) {
        const existing = getRoadmapRow(body.id);
        if (!existing || existing.user_id !== gate.id) return Response.json({ error: "not_found" }, { status: 404 });
        deleteRoadmapRow(body.id);
        return Response.json({ ok: true });
      }
      const title = sanitizeText(body?.title, 100);
      const status = body?.status && STATUSES.has(body.status) ? body.status : "potential";
      if (!title) return Response.json({ error: "invalid_item" }, { status: 400 });
      if (body?.id) {
        const existing = getRoadmapRow(body.id);
        if (!existing || existing.user_id !== gate.id) return Response.json({ error: "not_found" }, { status: 404 });
      }
      const id = body?.id ?? randomBytes(8).toString("hex");
      upsertRoadmapRow({
        id,
        title,
        status,
        startDate: body?.startDate ?? null,
        endDate: body?.endDate ?? null,
        notes: sanitizeText(body?.notes, 240) || null,
      });
      return Response.json({ ok: true, id });
    } catch {
      return Response.json({ error: "forbidden" }, { status: 403 });
    }
  });
}
