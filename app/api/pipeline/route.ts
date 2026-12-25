import { withSessionUser } from "@/lib/auth";
import { fetchJobLogs, fetchPipelines } from "@/lib/github-pipeline";
import { guardRead } from "@/lib/guard";

export async function GET(request: Request) {
  const gate = await guardRead(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, async () => {
    const url = new URL(request.url);
    const repo = url.searchParams.get("repo");
    const jobId = url.searchParams.get("jobId");
    if (repo && jobId) {
      try {
        const logs = await fetchJobLogs(repo, Number(jobId));
        return Response.json({ logs }, { headers: { "cache-control": "no-store" } });
      } catch {
        return Response.json({ error: "logs_unavailable" }, { status: 400 });
      }
    }
    return Response.json(await fetchPipelines(), { headers: { "cache-control": "no-store" } });
  });
}
