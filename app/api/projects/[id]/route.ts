import { withSessionUser } from "@/lib/auth";
import { guardMutation, guardRead } from "@/lib/guard";
import { addMember, projectDetail, updateProject, type ProjectRole } from "@/lib/projects";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await guardRead(request);
  if (gate instanceof Response) return gate;
  const { id } = await context.params;
  return withSessionUser(gate, async () => {
    const detail = await projectDetail(id);
    if (!detail) return Response.json({ error: "not_found" }, { status: 404 });
    return Response.json(detail, { headers: { "cache-control": "no-store" } });
  });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await guardMutation(request);
  if (gate instanceof Response) return gate;
  const { id } = await context.params;
  return withSessionUser(gate, async () => {
    const body = (await request.json().catch(() => null)) as {
      action?: string;
      name?: string;
      description?: string;
      links?: string[];
      environments?: string[];
      username?: string;
      role?: ProjectRole;
    } | null;
    try {
      if (body?.action === "member" && body.username) {
        addMember(id, body.username, body.role ?? "viewer");
        return Response.json({ ok: true });
      }
      updateProject(id, body ?? {});
      return Response.json({ ok: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : "forbidden";
      return Response.json({ error: message }, { status: message === "not_found" ? 404 : 403 });
    }
  });
}
