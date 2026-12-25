import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { POST as featurePost } from "../app/api/projects/[id]/features/route";
import { GET as projectGet } from "../app/api/projects/[id]/route";
import { GET as roadmapGet } from "../app/api/projects/[id]/roadmap/route";
import { discoverProjects, listVisibleProjects } from "../lib/projects";
import { saveGithubToken } from "../lib/secrets";
import { asAdmin, sessionCookie, setupTestEnv } from "./helpers";

describe("add suggestion to roadmap", () => {
  beforeEach(async () => {
    await setupTestEnv();
    asAdmin(() => saveGithubToken("ghp_roadmap_token", "wizhardhacker1"));
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/user/repos")) {
        return Response.json([{ name: "GROK-UI", full_name: "wizhardhacker1/GROK-UI", private: true, html_url: "https://github.com/wizhardhacker1/GROK-UI", default_branch: "main", pushed_at: new Date().toISOString() }]);
      }
      if (url.includes("/actions/runs") && url.includes("/jobs")) return Response.json({ jobs: [] });
      if (url.includes("/actions/runs")) return Response.json({ workflow_runs: [] });
      if (url.includes("/releases/latest")) return Response.json({ tag_name: "v1.0.0" });
      return Response.json([]);
    });
  });

  it("persists an AI suggestion onto the project and its roadmap view", async () => {
    await asAdmin(() => discoverProjects());
    const id = asAdmin(() => listVisibleProjects()[0].id);
    const cookie = await sessionCookie();
    const created = await featurePost(
      new Request(`http://localhost/api/projects/${id}/features`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie, "sec-fetch-site": "same-origin" },
        body: JSON.stringify({
          title: "Release checklist",
          description: "Delivery teams need a go/no-go gate.",
          priority: "high",
          status: "potential",
          kind: "feature",
        }),
      }),
      { params: Promise.resolve({ id }) },
    );
    expect(created.status).toBe(200);

    const detail = await projectGet(new Request(`http://localhost/api/projects/${id}`, { headers: { cookie } }), {
      params: Promise.resolve({ id }),
    });
    const project = await detail.json();
    expect(project.features.some((item: { title: string }) => item.title === "Release checklist")).toBe(true);

    const roadmap = await roadmapGet(new Request(`http://localhost/api/projects/${id}/roadmap`, { headers: { cookie } }), {
      params: Promise.resolve({ id }),
    });
    const board = await roadmap.json();
    expect(board.items.some((item: { title: string; status: string }) => item.title === "Release checklist" && item.status === "potential")).toBe(true);

    const page = fs.readFileSync(path.join(process.cwd(), "app/(app)/projects/[id]/page.tsx"), "utf8");
    expect(page).toContain("Added");
    expect(page).toContain("cached by commit");
    expect(page).toContain("if (!response.ok)");
  });
});
