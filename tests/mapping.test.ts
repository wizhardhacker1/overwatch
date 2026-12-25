import { beforeEach, describe, expect, it } from "vitest";
import { ciPassRate, mapDependabotAlert, mapPull, mapRepo, mapRun } from "../lib/mapping";
import { asAdmin, setupTestEnv } from "./helpers";

describe("GitHub data mapping", () => {
  beforeEach(async () => {
    await setupTestEnv();
  });

  it("maps repos, pulls, runs, and alerts from API payloads", () => {
    asAdmin(() => {
      const repo = mapRepo({
        name: "HIVE-SECURITY",
        full_name: "wizhardhacker1/HIVE-SECURITY",
        private: true,
        language: "Rust",
        default_branch: "main",
        html_url: "https://github.com/wizhardhacker1/HIVE-SECURITY",
        pushed_at: "2026-12-24T00:00:00Z",
      });
      expect(repo.private).toBe(true);

      const pull = mapPull({
        id: 9,
        number: 12,
        title: "Harden token scopes",
        html_url: "https://github.com/wizhardhacker1/HIVE-SECURITY/pull/12",
        created_at: "2026-12-24T00:00:00Z",
        updated_at: "2026-12-24T00:00:00Z",
        user: { login: "cursoragent" },
        head: { ref: "cursor/audit" },
        base: { repo: { name: "HIVE-SECURITY" } },
      });
      expect(pull.number).toBe(12);
      expect(pull.bot).toBe(true);

      const run = mapRun({
        id: 101,
        name: "ci",
        status: "completed",
        conclusion: "success",
        html_url: "https://github.com/wizhardhacker1/Nexus-Trader/actions/runs/101",
        created_at: "2026-12-24T00:00:00Z",
        head_branch: "main",
        actor: { login: "wizhardhacker1" },
        repository: { name: "Nexus-Trader" },
      });
      expect(ciPassRate([run, { ...run, id: 2, conclusion: "failure" }])).toBe(50);

      const alert = mapDependabotAlert(
        {
          number: 1,
          state: "open",
          html_url: "https://github.com/wizhardhacker1/findPHI/security/dependabot/1",
          created_at: "2026-12-24T00:00:00Z",
          security_advisory: { summary: "Prototype pollution", severity: "high" },
        },
        "findPHI",
      );
      expect(alert.severity).toBe("high");
    });
  });

  it("drops unsafe URLs", () => {
    const repo = mapRepo({ name: "x", html_url: "javascript:alert(1)" });
    expect(repo.htmlUrl).toBe("");
  });
});
