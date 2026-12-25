import { withSessionUser } from "@/lib/auth";
import { guardRead } from "@/lib/guard";
import { fetchRoadmap } from "@/lib/github-roadmap";
import { listFeatures, memberRole, projectDetail } from "@/lib/projects";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await guardRead(request);
  if (gate instanceof Response) return gate;
  const { id } = await context.params;
  return withSessionUser(gate, async () => {
    if (!memberRole(id)) return Response.json({ error: "not_found" }, { status: 404 });
    const project = await projectDetail(id);
    if (!project) return Response.json({ error: "not_found" }, { status: 404 });
    const roadmap = await fetchRoadmap();
    const repos = (project.repos ?? []).map((repo) => repo.toLowerCase());
    const matchesRepo = (repo: string | null | undefined) => Boolean(repo && repos.includes(repo.toLowerCase()));
    const features = listFeatures(id).map((feature) => ({
      id: String(feature.id),
      title: String(feature.title),
      status: String(feature.status),
      source: "project",
      repo: feature.linked_repo ? String(feature.linked_repo) : project.name,
      startDate: feature.start_date ? String(feature.start_date) : null,
      endDate: feature.target_date ? String(feature.target_date) : null,
    }));
    return Response.json(
      {
        project: { id: project.id, name: project.name },
        source: roadmap.source,
        milestones: roadmap.milestones.filter((milestone) => matchesRepo(milestone.repo)),
        items: [...roadmap.items.filter((item) => matchesRepo(item.repo)), ...features],
      },
      { headers: { "cache-control": "no-store" } },
    );
  });
}
