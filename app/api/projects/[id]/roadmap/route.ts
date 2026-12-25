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
    const repos = project.repos ?? [];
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
        milestones: roadmap.milestones.filter((milestone) => repos.includes(milestone.repo)),
        items: [...roadmap.items.filter((item) => item.repo && repos.includes(item.repo)), ...features],
      },
      { headers: { "cache-control": "no-store" } },
    );
  });
}
