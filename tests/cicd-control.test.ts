import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "../app/api/cicd/route";
import { renderTemplate } from "../lib/cicd-templates";
import { createUser } from "../lib/users";
import { asAdmin, sessionCookie, setupTestEnv } from "./helpers";

async function call(body: Record<string, unknown>, cookie: string) {
  return POST(
    new Request("http://localhost/api/cicd", {
      method: "POST",
      headers: { "content-type": "application/json", cookie, "sec-fetch-site": "same-origin" },
      body: JSON.stringify(body),
    }),
  );
}

describe("cicd control plane", () => {
  beforeEach(async () => {
    await setupTestEnv();
  });

  it("renders cache and matrix workflow options", () => {
    const yaml = renderTemplate("parallel-matrix", { runtime: "node", cache: true, matrixOs: ["ubuntu-latest", "windows-latest"], matrixRuntime: ["20", "22"] });
    expect(yaml).toContain("cache: npm");
    expect(yaml).toContain("windows-latest");
    expect(yaml).toContain("strategy:");
  });

  it("saves templates, flaky tests, and rejects a non-approver", async () => {
    const cookie = await sessionCookie();
    const saved = await call({ action: "save-template", slug: "smart-caching", yaml: "name: cached\n" }, cookie);
    expect(saved.status).toBe(200);
    const flaky = await call({ action: "save-flaky", repo: "overwatch", testName: "login is stable" }, cookie);
    expect(flaky.status).toBe(200);
    const listed = await GET(new Request("http://localhost/api/cicd", { headers: { cookie } }));
    const json = await listed.json();
    expect(json.templates.find((item: { slug: string }) => item.slug === "smart-caching").source).toBe("local");
    expect(json.flaky.ignoreList).toContain("login is stable");

    await call({ action: "save-gate", environment: "production", windowStart: "00:00", windowEnd: "23:59", approvers: "admin" }, cookie);
    const promotion = await call({ action: "request-promotion", projectId: "app", environment: "production" }, cookie);
    const created = await promotion.json();
    const approved = await call({ action: "decide-promotion", id: created.id, decision: "approved" }, cookie);
    expect(approved.status).toBe(200);

    await createUser({ username: "alice", password: "alice-password-1", role: "user" });
    const alice = await sessionCookie("alice");
    await call({ action: "save-gate", environment: "production", windowStart: "00:00", windowEnd: "23:59", approvers: "admin" }, alice);
    const alicePromotion = await call({ action: "request-promotion", projectId: "app", environment: "production" }, alice);
    const aliceCreated = await alicePromotion.json();
    const denied = await call({ action: "decide-promotion", id: aliceCreated.id, decision: "approved" }, alice);
    expect(denied.status).toBe(403);
  });

  it("rejects cross-site mutations and unsafe rollout URLs", async () => {
    const cookie = await sessionCookie();
    const csrf = await POST(
      new Request("http://localhost/api/cicd", {
        method: "POST",
        headers: { "content-type": "application/json", cookie, "sec-fetch-site": "cross-site" },
        body: JSON.stringify({ action: "save-flaky", repo: "overwatch", testName: "x" }),
      }),
    );
    expect(csrf.status).toBe(403);
    const unsafe = await call(
      {
        action: "save-rollout",
        projectId: "app",
        strategy: "canary",
        stages: "10,50,100",
        healthUrl: "https://127.0.0.1/health",
        repo: "owner/repo",
        workflow: "rollback.yml",
      },
      cookie,
    );
    expect(unsafe.status).toBe(400);
  });

  it("opens a template pull request only through the mocked GitHub API", async () => {
    const cookie = await sessionCookie();
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/repos/owner/repo")) return Response.json({ default_branch: "main" });
      if (url.includes("/git/ref/heads/main")) return Response.json({ object: { sha: "abc" } });
      if (url.endsWith("/git/refs") && method === "POST") return Response.json({ ref: "refs/heads/overwatch-workflow" });
      if (url.includes("/contents/") && method === "PUT") return Response.json({ content: { path: ".github/workflows/overwatch.yml" } });
      if (url.endsWith("/pulls") && method === "POST") return Response.json({ html_url: "https://github.com/owner/repo/pull/9" });
      return Response.json({ message: "unexpected" }, { status: 500 });
    });
    const { saveGithubToken } = await import("../lib/secrets");
    asAdmin(() => saveGithubToken("ghp_cicd_token", "owner"));
    const response = await call(
      { action: "open-pr", repo: "owner/repo", branch: "overwatch-workflow", path: ".github/workflows/overwatch.yml", yaml: "name: ci\n" },
      cookie,
    );
    const json = await response.json();
    expect(response.status).toBe(200);
    expect(json.url).toContain("/pull/9");
    spy.mockRestore();
  });
});
