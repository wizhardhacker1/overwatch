import { withSessionUser } from "@/lib/auth";
import { guardMutation, guardRead } from "@/lib/guard";
import { createManualProject, discoverProjects, listVisibleProjects, projectCard } from "@/lib/projects";

export async function GET(request: Request) {
  const gate = await guardRead(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, async () => {
    await discoverProjects();
    const rows = listVisibleProjects();
    const projects = [];
    for (const row of rows) projects.push(await projectCard(row));
    return Response.json({ projects }, { headers: { "cache-control": "no-store" } });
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
