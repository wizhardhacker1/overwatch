import { withSessionUser } from "@/lib/auth";
import { clearUserGithubCache, fetchGithubSnapshot } from "@/lib/github";
import { guardMutation } from "@/lib/guard";

export async function POST(request: Request) {
  const gate = await guardMutation(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, async () => {
    clearUserGithubCache(gate.id);
    const snapshot = await fetchGithubSnapshot();
    return Response.json(
      {
        source: snapshot.source,
        syncedAt: snapshot.syncedAt,
        cached: snapshot.cached,
        openPrs: snapshot.stats.openPrs,
        repos: snapshot.repos.map((repo) => ({
          name: repo.name,
          status: repo.status,
          openPrs: repo.openPrs,
          healthReasons: repo.healthReasons,
        })),
      },
      { headers: { "cache-control": "no-store" } },
    );
  });
}
