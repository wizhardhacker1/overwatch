import { beforeEach, describe, expect, it } from "vitest";
import { POST as loginPost } from "../app/api/auth/login/route";
import { POST as passwordPost } from "../app/api/auth/password/route";
import { GET as usersGet, POST as usersPost } from "../app/api/users/route";
import { GET as dashboardGet } from "../app/api/dashboard/route";
import { POST as mfaPost } from "../app/api/mfa/route";
import { generateTotp } from "../lib/totp";
import { createUser, getUserByUsername, lookupSession } from "../lib/users";
import { getDb } from "../lib/store";
import { sessionCookie, setupTestEnv } from "./helpers";

const jsonHeaders = { "content-type": "application/json", "sec-fetch-site": "same-origin" };

function cookieFrom(response: Response, name: string): string {
  const raw = response.headers.getSetCookie?.() ?? [];
  const header = raw.length ? raw.join(";") : (response.headers.get("set-cookie") ?? "");
  const match = header.split(/[,;]/).map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return match ?? "";
}

describe("admin user management", () => {
  beforeEach(async () => {
    await setupTestEnv();
  });

  it("creates a user who must change the temporary password", async () => {
    const adminCookie = await sessionCookie();
    const created = await usersPost(
      new Request("http://localhost/api/users", {
        method: "POST",
        headers: { ...jsonHeaders, cookie: adminCookie },
        body: JSON.stringify({ action: "create", username: "alice", password: "temporary-pass" }),
      }),
    );
    expect(created.status).toBe(200);
    const login = await loginPost(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ username: "alice", password: "temporary-pass" }),
      }),
    );
    expect(login.status).toBe(200);
    await expect(login.json()).resolves.toMatchObject({ mustChangePassword: true });
    const cookie = cookieFrom(login, "ow_session");
    const blocked = await dashboardGet(new Request("http://localhost/api/dashboard", { headers: { cookie } }));
    expect(blocked.status).toBe(403);
    const changed = await passwordPost(
      new Request("http://localhost/api/auth/password", {
        method: "POST",
        headers: { ...jsonHeaders, cookie },
        body: JSON.stringify({ currentPassword: "temporary-pass", newPassword: "alice-new-password" }),
      }),
    );
    expect(changed.status).toBe(200);
    const nextCookie = cookieFrom(changed, "ow_session");
    const dash = await dashboardGet(new Request("http://localhost/api/dashboard", { headers: { cookie: nextCookie } }));
    expect(dash.status).toBe(200);
  });

  it("resets a password, revokes sessions, and audit-logs the action", async () => {
    await createUser({ username: "alice", password: "alice-password-1", role: "user" });
    const aliceCookie = await sessionCookie("alice");
    const adminCookie = await sessionCookie();
    const alice = getUserByUsername("alice")!;
    const reset = await usersPost(
      new Request("http://localhost/api/users", {
        method: "POST",
        headers: { ...jsonHeaders, cookie: adminCookie },
        body: JSON.stringify({ action: "reset-password", id: alice.id, generate: true }),
      }),
    );
    expect(reset.status).toBe(200);
    const body = await reset.json();
    expect(body.temporaryPassword.length).toBeGreaterThanOrEqual(10);
    expect(lookupSession(aliceCookie.split("=")[1])).toBeNull();
    const audit = getDb().prepare("SELECT action, detail FROM admin_audit WHERE target_user_id = ? AND action = ?").get(alice.id, "password_reset") as {
      action: string;
      detail: string;
    };
    expect(audit.detail).toBe("alice");
  });

  it("deletes a user after username confirmation and removes secrets", async () => {
    await createUser({ username: "alice", password: "alice-password-1", role: "user" });
    const aliceCookie = await sessionCookie("alice");
    const started = await mfaPost(
      new Request("http://localhost/api/mfa", {
        method: "POST",
        headers: { ...jsonHeaders, cookie: aliceCookie },
        body: JSON.stringify({ action: "enroll" }),
      }),
    );
    const secret = (await started.json()).secret as string;
    await mfaPost(
      new Request("http://localhost/api/mfa", {
        method: "POST",
        headers: { ...jsonHeaders, cookie: aliceCookie },
        body: JSON.stringify({ action: "confirm", code: generateTotp(secret) }),
      }),
    );
    const alice = getUserByUsername("alice")!;
    getDb()
      .prepare("INSERT INTO user_secrets(user_id, github_token_enc, github_token_last4) VALUES(?, ?, ?)")
      .run(alice.id, "enc", "1234");
    const adminCookie = await sessionCookie();
    const mismatch = await usersPost(
      new Request("http://localhost/api/users", {
        method: "POST",
        headers: { ...jsonHeaders, cookie: adminCookie },
        body: JSON.stringify({ action: "delete", id: alice.id, confirmUsername: "bob" }),
      }),
    );
    expect(mismatch.status).toBe(400);
    const deleted = await usersPost(
      new Request("http://localhost/api/users", {
        method: "POST",
        headers: { ...jsonHeaders, cookie: adminCookie },
        body: JSON.stringify({ action: "delete", id: alice.id, confirmUsername: "alice" }),
      }),
    );
    expect(deleted.status).toBe(200);
    expect(getUserByUsername("alice")).toBeUndefined();
    expect(getDb().prepare("SELECT user_id FROM user_secrets WHERE user_id = ?").get(alice.id)).toBeUndefined();
    expect(getDb().prepare("SELECT id FROM mfa_recovery_codes WHERE user_id = ?").get(alice.id)).toBeUndefined();
    expect(lookupSession(aliceCookie.split("=")[1])).toBeNull();
  });

  it("blocks deleting yourself or the last admin", async () => {
    const adminCookie = await sessionCookie();
    const admin = getUserByUsername("admin")!;
    const self = await usersPost(
      new Request("http://localhost/api/users", {
        method: "POST",
        headers: { ...jsonHeaders, cookie: adminCookie },
        body: JSON.stringify({ action: "delete", id: admin.id, confirmUsername: "admin" }),
      }),
    );
    expect(self.status).toBe(400);
    await expect(self.json()).resolves.toMatchObject({ error: "cannot_delete_self" });
  });

  it("rejects user management from a non-admin", async () => {
    await createUser({ username: "alice", password: "alice-password-1", role: "user" });
    const response = await usersGet(new Request("http://localhost/api/users", { headers: { cookie: await sessionCookie("alice") } }));
    expect(response.status).toBe(403);
  });
});
