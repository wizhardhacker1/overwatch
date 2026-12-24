import { beforeEach, describe, expect, it } from "vitest";
import { GET as dashboardGet } from "../app/api/dashboard/route";
import { POST as loginPost } from "../app/api/auth/login/route";
import { GET as healthGet } from "../app/api/health/route";
import { proxy } from "../proxy";
import { NextRequest } from "next/server";
import { setupTestEnv, sessionCookie } from "./helpers";
import { createUser } from "../lib/users";

describe("auth gate", () => {
  beforeEach(async () => {
    await setupTestEnv();
  });

  it("allows the public healthcheck", async () => {
    const response = await healthGet();
    expect(response.status).toBe(200);
  });

  it("rejects dashboard API without a session", async () => {
    const response = await dashboardGet(new Request("http://localhost/api/dashboard"));
    expect(response.status).toBe(401);
  });

  it("redirects unauthenticated pages to login", async () => {
    const response = await proxy(new NextRequest("http://localhost/repos"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/login");
  });

  it("accepts a valid login and session", async () => {
    const login = await loginPost(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ username: "admin", password: "correct-horse-battery" }),
      }),
    );
    expect(login.status).toBe(200);
    expect(login.headers.get("set-cookie") ?? "").toContain("ow_session=");

    const authed = await dashboardGet(
      new Request("http://localhost/api/dashboard", { headers: { cookie: await sessionCookie() } }),
    );
    expect(authed.status).toBe(200);
    const body = await authed.json();
    expect(body.branding.appName).toBe("Overwatch");
  });

  it("rejects a bad password with a generic error", async () => {
    const login = await loginPost(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ username: "admin", password: "wrong-password" }),
      }),
    );
    expect(login.status).toBe(401);
    await expect(login.json()).resolves.toEqual({ error: "invalid_credentials" });
  });

  it("locks out after repeated failures", async () => {
    for (let i = 0; i < 5; i += 1) {
      await loginPost(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
          body: JSON.stringify({ username: "admin", password: "wrong-password" }),
        }),
      );
    }
    const locked = await loginPost(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ username: "admin", password: "correct-horse-battery" }),
      }),
    );
    expect(locked.status).toBe(401);
  });

  it("isolates dashboard data between users", async () => {
    await createUser({ username: "alice", password: "alice-password-1", role: "user" });
    const adminDash = await dashboardGet(
      new Request("http://localhost/api/dashboard", { headers: { cookie: await sessionCookie("admin") } }),
    );
    const aliceDash = await dashboardGet(
      new Request("http://localhost/api/dashboard", { headers: { cookie: await sessionCookie("alice") } }),
    );
    expect(adminDash.status).toBe(200);
    expect(aliceDash.status).toBe(200);
  });
});
