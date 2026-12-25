import { withSessionUser } from "@/lib/auth";
import { guardMutation, guardRead } from "@/lib/guard";
import { memberRole } from "@/lib/projects";
import { analyzeProject, readCachedProjectAnalysis } from "@/lib/project-analysis";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await guardRead(request);
  if (gate instanceof Response) return gate;
  const { id } = await context.params;
  return withSessionUser(gate, () => {
    if (!memberRole(id)) return Response.json({ error: "not_found" }, { status: 404 });
    return Response.json({ analysis: readCachedProjectAnalysis(id) }, { headers: { "cache-control": "no-store" } });
  });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await guardMutation(request);
  if (gate instanceof Response) return gate;
  const { id } = await context.params;
  return withSessionUser(gate, async () => {
    const body = (await request.json().catch(() => null)) as { force?: boolean } | null;
    try {
      const analysis = await analyzeProject(id, { force: Boolean(body?.force) });
      return Response.json({ analysis });
    } catch (error) {
      const message = error instanceof Error ? error.message : "analysis_failed";
      const status = message === "not_found" ? 404 : message === "rate_limited" ? 429 : 400;
      return Response.json({ error: message }, { status });
    }
  });
}
