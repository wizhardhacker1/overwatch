import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as dashboardGet } from "../app/api/dashboard/route";
import { POST as refreshPost } from "../app/api/refresh/route";
import { buildCompactContext } from "../lib/llm/context";
import { fetchGithubSnapshot } from "../lib/github";
import { saveGithubToken } from "../lib/secrets";
import { asAdmin, sessionCookie, setupTestEnv } from "./helpers";

const now = Date.now();

function mockGithub(state: { pulls: unknown[]; runs: unknown[]; issues?: unknown[] }) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/user/repos")) {
      return Response.json([
        {
          name: "HIVE-SECURITY",
          full_name: "wizhardhacker1/HIVE-SECURITY",
          private: true,
          language: "Rust",
          default_branch: "main",
          html_url: "https://github.com/wizhardhacker1/HIVE-SECURITY",
          pushed_at: new Date().toISOString(),
        },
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
    if (url.includes("/pulls")) return Response.json(state.pulls);
    if (url.includes("/issues")) return Response.json(state.issues ?? []);
    if (url.includes("/actions/runs")) return Response.json({ workflow_runs: state.runs });
    if (url.includes("/dependabot/") || url.includes("/code-scanning/")) return Response.json([]);
    return Response.json([]);
  });
}

describe("fresh repo health", () => {
  beforeEach(async () => {
    await setupTestEnv();
    asAdmin(() => saveGithubToken("ghp_health_token", "wizhardhacker1"));
  });

  it("never counts closed or merged pull requests as open", async () => {
    const spy = mockGithub({
      pulls: [
        { id: 5, number: 5, title: "closed", state: "closed", closed_at: new Date().toISOString(), html_url: "https://github.com/wizhardhacker1/HIVE-SECURITY/pull/5", user: { login: "a" }, head: { ref: "x" }, base: { repo: { name: "HIVE-SECURITY" } } },
        { id: 3, number: 3, title: "merged", state: "closed", merged_at: new Date().toISOString(), html_url: "https://github.com/wizhardhacker1/HIVE-SECURITY/pull/3", user: { login: "a" }, head: { ref: "x" }, base: { repo: { name: "HIVE-SECURITY" } } },
      ],
      runs: [{ id: 1, name: "ci", status: "completed", conclusion: "success", head_branch: "main", created_at: new Date().toISOString(), html_url: "https://github.com/wizhardhacker1/HIVE-SECURITY/actions/runs/1" }],
    });
    const snapshot = await asAdmin(() => fetchGithubSnapshot());
    expect(snapshot.pulls).toHaveLength(0);
    expect(snapshot.repos.every((repo) => repo.openPrs === 0)).toBe(true);
    spy.mockRestore();
  });

  it("treats a repo as healthy when the latest default-branch run passed, even if an older run failed", async () => {
    const spy = mockGithub({
      pulls: [],
      runs: [
        { id: 2, name: "ci", status: "completed", conclusion: "success", head_branch: "main", created_at: new Date(now).toISOString(), html_url: "https://github.com/wizhardhacker1/overwatch/actions/runs/2" },
        { id: 1, name: "ci", status: "completed", conclusion: "failure", head_branch: "main", created_at: new Date(now - 86_400_000).toISOString(), html_url: "https://github.com/wizhardhacker1/overwatch/actions/runs/1" },
      ],
    });
    const snapshot = await asAdmin(() => fetchGithubSnapshot());
    const overwatch = snapshot.repos.find((repo) => repo.name === "overwatch");
    expect(overwatch?.status).toBe("healthy");
    expect(overwatch?.healthReasons).toEqual([]);
    spy.mockRestore();
  });

  it("includes exact health reasons in the dashboard and chat context", async () => {
    const spy = mockGithub({
      pulls: [],
      issues: [{ id: 9, number: 9, title: "Login timeout", state: "open", html_url: "https://github.com/wizhardhacker1/overwatch/issues/9", created_at: new Date().toISOString() }],
      runs: [{ id: 4, name: "ci", status: "completed", conclusion: "failure", head_branch: "main", created_at: new Date().toISOString(), html_url: "https://github.com/wizhardhacker1/overwatch/actions/runs/4" }],
    });
    const cookie = await sessionCookie();
    const response = await dashboardGet(new Request("http://localhost/api/dashboard", { headers: { cookie } }));
    const json = await response.json();
    const overwatch = json.repos.find((repo: { name: string }) => repo.name === "overwatch");
    expect(overwatch.status).toBe("needs_attention");
    expect(overwatch.healthReasons.join(" ")).toMatch(/Latest default-branch CI run failed/);
    const context = asAdmin(() => buildCompactContext(json, "why does overwatch need attention"));
    expect(context).toContain("Latest default-branch CI run failed");
    expect(context).toContain("sync=");
    spy.mockRestore();
  });

  it("refresh clears the user cache and updates syncedAt and open PR counts", async () => {
    const state = {
      pulls: [] as unknown[],
      runs: [{ id: 2, name: "ci", status: "completed", conclusion: "success", head_branch: "main", created_at: new Date().toISOString(), html_url: "https://example.com/run" }],
    };
    const spy = mockGithub(state);
    const cookie = await sessionCookie();
    const first = await dashboardGet(new Request("http://localhost/api/dashboard", { headers: { cookie } }));
    const before = await first.json();
    expect(before.stats.openPrs).toBe(0);
    state.pulls = [
      { id: 8, number: 8, title: "still open", state: "open", html_url: "https://github.com/wizhardhacker1/overwatch/pull/8", created_at: new Date().toISOString(), updated_at: new Date().toISOString(), user: { login: "a" }, head: { ref: "feat" }, base: { repo: { name: "overwatch" } } },
    ];
    const cached = await dashboardGet(new Request("http://localhost/api/dashboard", { headers: { cookie } }));
    expect((await cached.json()).stats.openPrs).toBe(0);
    const refreshed = await refreshPost(
      new Request("http://localhost/api/refresh", {
        method: "POST",
        headers: { cookie, "sec-fetch-site": "same-origin" },
      }),
    );
    const json = await refreshed.json();
    expect(refreshed.status).toBe(200);
    expect(json.openPrs).toBe(2);
    expect(Date.parse(json.syncedAt)).toBeGreaterThanOrEqual(Date.parse(before.syncedAt));
    spy.mockRestore();
  });
});
