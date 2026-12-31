import { execFileSync } from "node:child_process";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { POST as loginPost } from "../app/api/auth/login/route";
import { POST as mfaLoginPost } from "../app/api/auth/mfa/route";
import { GET as mfaGet, POST as mfaPost } from "../app/api/mfa/route";
import { POST as usersPost } from "../app/api/users/route";
import { GET as dashboardGet } from "../app/api/dashboard/route";
import { generateTotp, verifyTotp } from "../lib/totp";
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

async function login(username: string, password: string) {
  return loginPost(
    new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ username, password }),
    }),
  );
}

async function enroll(cookie: string) {
  const started = await mfaPost(
    new Request("http://localhost/api/mfa", {
      method: "POST",
      headers: { ...jsonHeaders, cookie },
      body: JSON.stringify({ action: "enroll" }),
    }),
  );
  expect(started.status).toBe(200);
  const body = await started.json();
  expect(body.secret).toMatch(/^[A-Z2-7]+$/);
  expect(body.qrSvg).toContain("<svg");
  expect(body.qrSvg).not.toMatch(/https?:\/\/.*qr/i);
  const code = generateTotp(body.secret);
  const confirmed = await mfaPost(
    new Request("http://localhost/api/mfa", {
      method: "POST",
      headers: { ...jsonHeaders, cookie },
      body: JSON.stringify({ action: "confirm", code }),
    }),
  );
  expect(confirmed.status).toBe(200);
  const confirmedBody = await confirmed.json();
  expect(confirmedBody.recoveryCodes).toHaveLength(10);
  return { secret: body.secret as string, recoveryCodes: confirmedBody.recoveryCodes as string[], confirmCode: code };
}

describe("totp mfa", () => {
  beforeEach(async () => {
    await setupTestEnv();
  });

  it("enrolls with a confirmed code and keeps the existing session valid", async () => {
    const cookie = await sessionCookie();
    const { recoveryCodes } = await enroll(cookie);
    const status = await mfaGet(new Request("http://localhost/api/mfa", { headers: { cookie } }));
    expect(await status.json()).toMatchObject({ enabled: true, recoveryRemaining: 10 });
    const dash = await dashboardGet(new Request("http://localhost/api/dashboard", { headers: { cookie } }));
    expect(dash.status).toBe(200);
    const stored = getDb().prepare("SELECT totp_secret_enc, totp_enabled FROM users WHERE username = ?").get("admin") as {
      totp_secret_enc: string;
      totp_enabled: number;
    };
    expect(stored.totp_enabled).toBe(1);
    expect(stored.totp_secret_enc).not.toContain(recoveryCodes[0]);
    const hashes = getDb().prepare("SELECT code_hash FROM mfa_recovery_codes").all() as Array<{ code_hash: string }>;
    expect(hashes).toHaveLength(10);
    expect(hashes.every((row) => row.code_hash.startsWith("$argon2id$"))).toBe(true);
  });

  it("does not reveal MFA before the password is verified", async () => {
    const cookie = await sessionCookie();
    await enroll(cookie);
    const failed = await login("admin", "wrong-password");
    expect(failed.status).toBe(401);
    await expect(failed.json()).resolves.toEqual({ error: "invalid_credentials" });
    expect(failed.headers.get("set-cookie") ?? "").not.toContain("ow_mfa=");
  });

  it("requires a second step after a correct password and rejects a wrong code", async () => {
    const cookie = await sessionCookie();
    const { secret } = await enroll(cookie);
    const first = await login("admin", "correct-horse-battery");
    expect(first.status).toBe(200);
    await expect(first.json()).resolves.toMatchObject({ ok: true, mfaRequired: true });
    const clearedSession = cookieFrom(first, "ow_session");
    expect(clearedSession === "" || clearedSession === "ow_session=").toBe(true);
    const pending = cookieFrom(first, "ow_mfa");
    expect(pending).toContain("ow_mfa=");
    const blocked = await dashboardGet(new Request("http://localhost/api/dashboard", { headers: { cookie: pending } }));
    expect(blocked.status).toBe(401);

    const wrong = await mfaLoginPost(
      new Request("http://localhost/api/auth/mfa", {
        method: "POST",
        headers: { ...jsonHeaders, cookie: pending },
        body: JSON.stringify({ code: "000000" }),
      }),
    );
    expect(wrong.status).toBe(401);

    const ok = await mfaLoginPost(
      new Request("http://localhost/api/auth/mfa", {
        method: "POST",
        headers: { ...jsonHeaders, cookie: pending },
        body: JSON.stringify({ code: generateTotp(secret, Date.now() + 30_000) }),
      }),
    );
    expect(ok.status).toBe(200);
    expect(ok.headers.get("set-cookie") ?? "").toContain("ow_session=");
  });

  it("rejects reuse of the same TOTP code", async () => {
    const cookie = await sessionCookie();
    const { secret, confirmCode } = await enroll(cookie);
    const first = await login("admin", "correct-horse-battery");
    const pending = cookieFrom(first, "ow_mfa");
    const replay = await mfaLoginPost(
      new Request("http://localhost/api/auth/mfa", {
        method: "POST",
        headers: { ...jsonHeaders, cookie: pending },
        body: JSON.stringify({ code: confirmCode }),
      }),
    );
    expect(replay.status).toBe(401);
    const next = generateTotp(secret, Date.now() + 30_000);
    const accepted = await mfaLoginPost(
      new Request("http://localhost/api/auth/mfa", {
        method: "POST",
        headers: { ...jsonHeaders, cookie: pending },
        body: JSON.stringify({ code: next }),
      }),
    );
    expect([200, 401]).toContain(accepted.status);
    if (next === confirmCode) expect(accepted.status).toBe(401);
  });

  it("accepts ±1 time step and rejects a wider skew", () => {
    const secret = "JBSWY3DPEHPK3PXP";
    const now = 1_700_000_000_000;
    const current = generateTotp(secret, now);
    const previous = generateTotp(secret, now - 30_000);
    const next = generateTotp(secret, now + 30_000);
    const tooOld = generateTotp(secret, now - 60_000);
    expect(verifyTotp(secret, current, null, now)).toBeTypeOf("number");
    expect(verifyTotp(secret, previous, null, now)).toBeTypeOf("number");
    expect(verifyTotp(secret, next, null, now)).toBeTypeOf("number");
    expect(verifyTotp(secret, tooOld, null, now)).toBeNull();
  });

  it("consumes a recovery code once", async () => {
    const cookie = await sessionCookie();
    const { recoveryCodes } = await enroll(cookie);
    const first = await login("admin", "correct-horse-battery");
    const pending = cookieFrom(first, "ow_mfa");
    const used = await mfaLoginPost(
      new Request("http://localhost/api/auth/mfa", {
        method: "POST",
        headers: { ...jsonHeaders, cookie: pending },
        body: JSON.stringify({ code: recoveryCodes[0] }),
      }),
    );
    expect(used.status).toBe(200);
    const againLogin = await login("admin", "correct-horse-battery");
    const pending2 = cookieFrom(againLogin, "ow_mfa");
    const reused = await mfaLoginPost(
      new Request("http://localhost/api/auth/mfa", {
        method: "POST",
        headers: { ...jsonHeaders, cookie: pending2 },
        body: JSON.stringify({ code: recoveryCodes[0] }),
      }),
    );
    expect(reused.status).toBe(401);
  });

  it("disables MFA with password and a valid code", async () => {
    const cookie = await sessionCookie();
    const { secret } = await enroll(cookie);
    const disabled = await mfaPost(
      new Request("http://localhost/api/mfa", {
        method: "POST",
        headers: { ...jsonHeaders, cookie },
        body: JSON.stringify({ action: "disable", password: "correct-horse-battery", code: generateTotp(secret, Date.now() + 30_000) }),
      }),
    );
    expect(disabled.status).toBe(200);
    const after = await login("admin", "correct-horse-battery");
    expect(after.status).toBe(200);
    expect(after.headers.get("set-cookie") ?? "").toContain("ow_session=");
    await expect(after.json()).resolves.not.toMatchObject({ mfaRequired: true });
  });

  it("lets an admin reset another user's MFA and writes an audit row", async () => {
    await createUser({ username: "alice", password: "alice-password-1", role: "user" });
    const aliceCookie = await sessionCookie("alice");
    await enroll(aliceCookie);
    const adminCookie = await sessionCookie("admin");
    const alice = getUserByUsername("alice")!;
    const reset = await usersPost(
      new Request("http://localhost/api/users", {
        method: "POST",
        headers: { ...jsonHeaders, cookie: adminCookie },
        body: JSON.stringify({ action: "reset-mfa", id: alice.id }),
      }),
    );
    expect(reset.status).toBe(200);
    const loginAlice = await login("alice", "alice-password-1");
    expect(loginAlice.headers.get("set-cookie") ?? "").toContain("ow_session=");
    const audit = getDb().prepare("SELECT action, detail FROM mfa_audit WHERE target_user_id = ?").get(alice.id) as {
      action: string;
      detail: string;
    };
    expect(audit.action).toBe("admin_reset");
    expect(audit.detail).toBe("alice");
  });

  it("clears MFA from the CLI script", async () => {
    const dir = process.env.OVERWATCH_DATA_DIR!;
    const cookie = await sessionCookie();
    await enroll(cookie);
    execFileSync("node", ["scripts/reset-mfa.mjs", "admin"], {
      env: { ...process.env, OVERWATCH_DATA_DIR: dir },
    });
    const after = await login("admin", "correct-horse-battery");
    expect(after.headers.get("set-cookie") ?? "").toContain("ow_session=");
    expect(lookupSession(cookie.split("=")[1])).toBeNull();
  });

  it("rate-limits repeated bad MFA codes", async () => {
    const cookie = await sessionCookie();
    const { secret } = await enroll(cookie);
    const first = await login("admin", "correct-horse-battery");
    const pending = cookieFrom(first, "ow_mfa");
    for (let i = 0; i < 5; i += 1) {
      await mfaLoginPost(
        new Request("http://localhost/api/auth/mfa", {
          method: "POST",
          headers: { ...jsonHeaders, cookie: pending },
          body: JSON.stringify({ code: "000000" }),
        }),
      );
    }
    const locked = await mfaLoginPost(
      new Request("http://localhost/api/auth/mfa", {
        method: "POST",
        headers: { ...jsonHeaders, cookie: pending },
        body: JSON.stringify({ code: generateTotp(secret, Date.now() + 30_000) }),
      }),
    );
    expect(locked.status).toBe(401);
  });

  it("rejects MFA mutations without CSRF", async () => {
    const cookie = await sessionCookie();
    const response = await mfaPost(
      new Request("http://localhost/api/mfa", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ action: "enroll" }),
      }),
    );
    expect(response.status).toBe(403);
  });
});
