import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as wizardPost, GET as wizardGet } from "../app/api/wizard/route";
import { sessionCookie, setupTestEnv } from "./helpers";

describe("setup wizard", () => {
  beforeEach(async () => {
    await setupTestEnv();
  });

  it("requires auth", async () => {
    const response = await wizardGet(new Request("http://localhost/api/wizard"));
    expect(response.status).toBe(401);
  });

  it("tests a GitHub token and stores only last 4", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/user")) return new Response(JSON.stringify({ login: "wizhardhacker1" }), { status: 200 });
      return new Response(JSON.stringify([{ full_name: "wizhardhacker1/overwatch" }]), { status: 200 });
    });
    const cookie = await sessionCookie();
    const response = await wizardPost(
      new Request("http://localhost/api/wizard", {
        method: "POST",
        headers: { "content-type": "application/json", cookie, "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ action: "github", token: "ghp_wizard_token_zzzz" }),
      }),
    );
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.login).toBe("wizhardhacker1");
    expect(JSON.stringify(json)).not.toContain("ghp_wizard_token_zzzz");
    vi.restoreAllMocks();
  });

  it("returns a plain-language error for a bad GitHub token", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("nope", { status: 401 }));
    const cookie = await sessionCookie();
    const response = await wizardPost(
      new Request("http://localhost/api/wizard", {
        method: "POST",
        headers: { "content-type": "application/json", cookie, "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ action: "github", token: "bad" }),
      }),
    );
    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.error).toMatch(/token/i);
    vi.restoreAllMocks();
  });
});
