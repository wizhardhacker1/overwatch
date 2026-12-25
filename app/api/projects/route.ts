import { withSessionUser } from "@/lib/auth";
import { guardMutation, guardRead } from "@/lib/guard";
import { createManualProject, discoverProjects, listVisibleProjects, projectCard } from "@/lib/projects";

export async function GET(request: Request) {
  const gate = await guardRead(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, async () => {
    const { fetchGithubSnapshot } = await import("@/lib/github");
    const snapshot = await fetchGithubSnapshot();
    await discoverProjects();
    const rows = listVisibleProjects();
    const projects = await Promise.all(rows.map((row) => projectCard(row)));
    return Response.json(
      { source: snapshot.source, error: snapshot.source === "error" ? snapshot.warnings[0] : null, projects },
      { headers: { "cache-control": "no-store" } },
    );
  });
}

export async function POST(request: Request) {
  const gate = await guardMutation(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, async () => {
    const body = (await request.json().catch(() => null)) as { name?: string; description?: string; repos?: string[] } | null;
    if (!body?.name) return Response.json({ error: "invalid_project" }, { status: 400 });
    const project = createManualProject({ name: body.name, description: body.description, repos: body.repos });
    return Response.json({ project: await projectCard(project) });
  });
}
