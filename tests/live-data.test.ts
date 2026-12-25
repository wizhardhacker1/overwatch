import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as dashboardGet } from "../app/api/dashboard/route";
import { GET as opsGet } from "../app/api/ops/route";
import { GET as pipelineGet } from "../app/api/pipeline/route";
import { GET as projectsGet } from "../app/api/projects/route";
import { GET as roadmapGet } from "../app/api/roadmap/route";
import { saveGithubToken } from "../lib/secrets";
import { asAdmin, sessionCookie, setupTestEnv } from "./helpers";

function githubMock(status = 200) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (status !== 200) return new Response(JSON.stringify({ message: "Bad credentials" }), { status });
    if (url.includes("/user/repos")) {
      return Response.json([
        {
          name: "overwatch",
          full_name: "wizhardhacker1/overwatch",
          private: true,
          language: "TypeScript",
          default_branch: "main",
          html_url: "https://github.com/wizhardhacker1/overwatch",
          pushed_at: new Date().toISOString(),
        },
      ]);
    }
    if (url.includes("/pulls")) return Response.json([]);
    if (url.includes("/actions/runs") && url.includes("/jobs")) return Response.json({ jobs: [] });
    if (url.includes("/actions/runs")) return Response.json({ workflow_runs: [] });
    if (url.includes("/dependabot/") || url.includes("/code-scanning/") || url.includes("/milestones") || url.includes("/issues")) {
      return Response.json([]);
    }
    if (url.includes("/releases/latest")) return Response.json({ tag_name: "v1.2.3" });
    if (url.includes("/tags")) return Response.json([]);
    return Response.json([]);
  });
}

async function sources() {
  const cookie = await sessionCookie();
  const headers = { cookie };
  const [dashboard, ops, pipeline, projects, roadmap] = await Promise.all([
    dashboardGet(new Request("http://localhost/api/dashboard", { headers })),
    opsGet(new Request("http://localhost/api/ops", { headers })),
    pipelineGet(new Request("http://localhost/api/pipeline", { headers })),
    projectsGet(new Request("http://localhost/api/projects", { headers })),
    roadmapGet(new Request("http://localhost/api/roadmap", { headers })),
  ]);
  return {
    overview: (await dashboard.json()).source,
    delivery: (await ops.json()).source,
    ci: (await pipeline.json()).source,
    projects: (await projects.json()).source,
    roadmap: (await roadmap.json()).source,
  };
}

describe("live data source", () => {
  beforeEach(async () => {
    await setupTestEnv();
    delete process.env.GITHUB_TOKEN;
  });

  it("uses sample data when the user has no GitHub token", async () => {
    const spy = githubMock();
    expect(await sources()).toEqual({
      overview: "sample",
      delivery: "sample",
      ci: "sample",
      projects: "sample",
      roadmap: "sample",
    });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("uses the saved per-user token for live overview, delivery, CI, projects, and roadmap", async () => {
    asAdmin(() => saveGithubToken("ghp_live_user_token", "wizhardhacker1"));
    const spy = githubMock();
    expect(await sources()).toEqual({
      overview: "live",
      delivery: "live",
      ci: "live",
      projects: "live",
      roadmap: "live",
    });
    expect(spy.mock.calls.some((call) => String(call[0]).includes("api.github.com"))).toBe(true);
    const auth = spy.mock.calls.map((call) => (call[1] as RequestInit | undefined)?.headers).find(Boolean) as Record<string, string>;
    expect(JSON.stringify(auth)).toContain("ghp_live_user_token");
    spy.mockRestore();
  });

  it("returns an error instead of sample data when the saved token is rejected", async () => {
    asAdmin(() => saveGithubToken("ghp_bad_token", "wizhardhacker1"));
    const spy = githubMock(401);
    const result = await sources();
    expect(result).toEqual({
      overview: "error",
      delivery: "error",
      ci: "error",
      projects: "error",
      roadmap: "error",
    });
    spy.mockRestore();
  });
});
