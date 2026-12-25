import { withSessionUser } from "@/lib/auth";
import { guardMutation, guardRead } from "@/lib/guard";
import { maybeCreateRemoteTicket, memberRole, upsertFeature, voteFeature } from "@/lib/projects";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await guardRead(request);
  if (gate instanceof Response) return gate;
  const { id } = await context.params;
  return withSessionUser(gate, async () => {
    if (!memberRole(id)) return Response.json({ error: "not_found" }, { status: 404 });
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await guardMutation(request);
  if (gate instanceof Response) return gate;
  const { id } = await context.params;
  return withSessionUser(gate, async () => {
    const body = (await request.json().catch(() => null)) as {
      action?: string;
      id?: string;
      title?: string;
      description?: string;
      priority?: string;
      status?: string;
      owner?: string;
      targetDate?: string | null;
      startDate?: string | null;
      progress?: number;
      linkedRepo?: string;
      linkedIssue?: string;
      jiraKey?: string;
      kind?: string;
      createRemote?: boolean;
    } | null;
    try {
      if (body?.action === "vote" && body.id) {
        voteFeature(id, body.id);
        return Response.json({ ok: true });
      }
      if (!body?.title && !body?.id) return Response.json({ error: "invalid_feature" }, { status: 400 });
      const remote = await maybeCreateRemoteTicket({
        optIn: Boolean(body?.createRemote),
        title: body?.title ?? "",
        description: body?.description ?? "",
        repo: body?.linkedRepo,
        jira: Boolean(body?.jiraKey) || body?.createRemote,
      });
      const featureId = upsertFeature(id, {
        id: body?.id,
        title: body?.title ?? "Untitled",
        description: body?.description,
        priority: body?.priority,
        status: body?.status,
        owner: body?.owner,
        targetDate: body?.targetDate,
        startDate: body?.startDate,
        progress: body?.progress,
        linkedRepo: body?.linkedRepo,
        linkedIssue: remote.created && remote.issue ? remote.issue : body?.linkedIssue,
        jiraKey: body?.jiraKey,
        kind: body?.kind,
      });
      return Response.json({ ok: true, id: featureId, remote });
    } catch (error) {
      const message = error instanceof Error ? error.message : "forbidden";
      return Response.json({ error: message }, { status: message === "not_found" ? 404 : 403 });
    }
  });
}
