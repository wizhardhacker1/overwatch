import { beforeEach, describe, expect, it } from "vitest";
import { GET as roadmapGet, POST as roadmapPost } from "../app/api/roadmap/route";
import { mapIssueToRoadmap, mapMilestone, milestoneProgress } from "../lib/roadmap";
import { createUser } from "../lib/users";
import { sessionCookie, setupTestEnv } from "./helpers";

describe("roadmap mapping and progress", () => {
  it("computes milestone percent from closed and open issues", () => {
    expect(milestoneProgress(2, 6)).toBe(75);
    expect(milestoneProgress(0, 0)).toBe(0);
    const milestone = mapMilestone({ number: 1, title: "v1", open_issues: 1, closed_issues: 3, due_on: "2026-12-31T00:00:00Z" }, "overwatch");
    expect(milestone.progress).toBe(75);
  });

  it("maps labeled issues onto the board", () => {
    const item = mapIssueToRoadmap(
      { number: 4, title: "Pipeline telemetry", state: "open", labels: [{ name: "roadmap" }], created_at: "2026-12-01T00:00:00Z" },
      "overwatch",
    );
    expect(item?.status).toBe("planned");
    const shipped = mapIssueToRoadmap({ number: 5, title: "Login", state: "closed", labels: [] }, "overwatch");
    expect(shipped?.status).toBe("shipped");
  });
});

describe("local roadmap authz", () => {
  beforeEach(async () => {
    await setupTestEnv();
  });

  it("requires auth and CSRF, and isolates items per user", async () => {
    const unauth = await roadmapPost(
      new Request("http://localhost/api/roadmap", {
        method: "POST",
        headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ title: "Secret idea" }),
      }),
    );
    expect(unauth.status).toBe(401);

    const adminCookie = await sessionCookie("admin");
    const csrf = await roadmapPost(
      new Request("http://localhost/api/roadmap", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: adminCookie, "sec-fetch-site": "cross-site" },
        body: JSON.stringify({ title: "Secret idea" }),
      }),
    );
    expect(csrf.status).toBe(403);

    const created = await roadmapPost(
      new Request("http://localhost/api/roadmap", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: adminCookie, "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ title: "Admin only feature", status: "planned" }),
      }),
    );
    expect(created.status).toBe(200);
    const { id } = await created.json();

    await createUser({ username: "alice", password: "alice-password-1", role: "user" });
    const aliceCookie = await sessionCookie("alice");
    const aliceList = await roadmapGet(new Request("http://localhost/api/roadmap", { headers: { cookie: aliceCookie } }));
    const aliceData = await aliceList.json();
    expect(aliceData.items.some((item: { title: string }) => item.title === "Admin only feature")).toBe(false);

    const steal = await roadmapPost(
      new Request("http://localhost/api/roadmap", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: aliceCookie, "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ id, title: "Hijacked", status: "shipped" }),
      }),
    );
    expect(steal.status).toBe(404);
  });
});
