import { beforeEach, describe, expect, it } from "vitest";
import { POST as botsPost } from "../app/api/bots/route";
import { sessionCookie, setupTestEnv } from "./helpers";

describe("add bot UI path", () => {
  beforeEach(async () => {
    await setupTestEnv();
  });

  it("requires auth and CSRF, then returns a one-time secret", async () => {
    const unauth = await botsPost(
      new Request("http://localhost/api/bots", {
        method: "POST",
        headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ action: "add", name: "Nightwatch" }),
      }),
    );
    expect(unauth.status).toBe(401);

    const cookie = await sessionCookie();
    const csrf = await botsPost(
      new Request("http://localhost/api/bots", {
        method: "POST",
        headers: { "content-type": "application/json", cookie, origin: "https://evil.example" },
        body: JSON.stringify({ action: "add", name: "Nightwatch" }),
      }),
    );
    expect(csrf.status).toBe(403);

    const created = await botsPost(
      new Request("http://localhost/api/bots", {
        method: "POST",
        headers: { "content-type": "application/json", cookie, "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ action: "add", name: "Nightwatch" }),
      }),
    );
    expect(created.status).toBe(200);
    const json = await created.json();
    expect(json.secret).toBeTruthy();
  });
});
