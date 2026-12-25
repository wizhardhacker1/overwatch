import { beforeEach, describe, expect, it } from "vitest";
import { GET as projectsGet, POST as projectsPost } from "../app/api/projects/route";
import { GET as projectGet, POST as projectPost } from "../app/api/projects/[id]/route";
import { POST as featuresPost } from "../app/api/projects/[id]/features/route";
import { renderSafeMarkdown } from "../lib/markdown";
import { createUser } from "../lib/users";
import { sessionCookie, setupTestEnv } from "./helpers";

describe("projects authz and sanitizer", () => {
  beforeEach(async () => {
    await setupTestEnv();
  });

  it("strips raw HTML from markdown descriptions", () => {
    const html = renderSafeMarkdown('Hello <script>alert(1)</script> **bold** [x](https://example.com)');
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain('href="https://example.com"');
  });

  it("requires auth and CSRF, and isolates projects across users", async () => {
    const unauth = await projectsGet(new Request("http://localhost/api/projects"));
    expect(unauth.status).toBe(401);

    const adminCookie = await sessionCookie("admin");
    const csrf = await projectsPost(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: adminCookie, "sec-fetch-site": "cross-site" },
        body: JSON.stringify({ name: "Secret App" }),
      }),
    );
    expect(csrf.status).toBe(403);

    const created = await projectsPost(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: adminCookie, "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ name: "Secret App", description: "Admin only" }),
      }),
    );
    expect(created.status).toBe(200);
    const { project } = await created.json();

    await createUser({ username: "alice", password: "alice-password-1", role: "user" });
    const aliceCookie = await sessionCookie("alice");
    const stolen = await projectGet(new Request(`http://localhost/api/projects/${project.id}`, { headers: { cookie: aliceCookie } }), {
      params: Promise.resolve({ id: project.id }),
    });
    expect(stolen.status).toBe(404);

    const edit = await featuresPost(
      new Request(`http://localhost/api/projects/${project.id}/features`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: aliceCookie, "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ title: "Hijack" }),
      }),
      { params: Promise.resolve({ id: project.id }) },
    );
    expect(edit.status).toBe(403);

    const member = await projectPost(
      new Request(`http://localhost/api/projects/${project.id}`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: adminCookie, "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ action: "member", username: "alice", role: "viewer" }),
      }),
      { params: Promise.resolve({ id: project.id }) },
    );
    expect(member.status).toBe(200);
    const visible = await projectGet(new Request(`http://localhost/api/projects/${project.id}`, { headers: { cookie: aliceCookie } }), {
      params: Promise.resolve({ id: project.id }),
    });
    expect(visible.status).toBe(200);
    const viewerEdit = await featuresPost(
      new Request(`http://localhost/api/projects/${project.id}/features`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: aliceCookie, "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ title: "Nope" }),
      }),
      { params: Promise.resolve({ id: project.id }) },
    );
    expect(viewerEdit.status).toBe(403);
  });
});
