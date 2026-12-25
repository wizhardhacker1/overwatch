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
      const code = error instanceof Error ? error.message : "analysis_failed";
      const message =
        code === "analysis_truncated"
          ? "The analysis was cut off before it finished. Try again."
          : code === "invalid_analysis" || error instanceof SyntaxError
            ? "The analysis response was not valid JSON. Try again."
            : code;
      const status = code === "not_found" ? 404 : code === "rate_limited" ? 429 : 400;
      return Response.json({ error: message }, { status });
    }
  });
}
