import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as botsGet, POST as botsPost } from "../app/api/bots/route";
import { GET as usersGet } from "../app/api/users/route";
import { POST as profilePost, GET as profileGet } from "../app/api/profile/route";
import { decryptSecret, encryptSecret } from "../lib/crypto-secret";
import { createUser } from "../lib/users";
import { bootstrap, needsSetup } from "../lib/bootstrap";
import { resetStoreForTests } from "../lib/store";
import { asAdmin, sessionCookie, setupTestEnv } from "./helpers";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

describe("multi-user isolation, secrets, bootstrap", () => {
  beforeEach(async () => {
    await setupTestEnv();
  });

  it("round-trips encryption and never returns a full token", async () => {
    const enc = encryptSecret("ghp_secret_token_value");
    expect(decryptSecret(enc)).toBe("ghp_secret_token_value");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ login: "wizhardhacker1" }), { status: 200 }),
    );
    const cookie = await sessionCookie();
    const saved = await profilePost(
      new Request("http://localhost/api/profile", {
        method: "POST",
        headers: { "content-type": "application/json", cookie, "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ githubToken: "ghp_secret_token_value" }),
      }),
    );
    expect(saved.status).toBe(200);
    const profile = await profileGet(new Request("http://localhost/api/profile", { headers: { cookie } }));
    const json = await profile.json();
    expect(JSON.stringify(json)).not.toContain("ghp_secret_token_value");
    expect(json.secrets.githubLast4).toBe("alue");
    fetchSpy.mockRestore();
  });

  it("prevents one user from reading another user's bots", async () => {
    await createUser({ username: "alice", password: "alice-password-1", role: "user" });
    const adminCookie = await sessionCookie("admin");
    await botsPost(
      new Request("http://localhost/api/bots", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: adminCookie, "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ action: "add", name: "AdminOnly" }),
      }),
    );
    const alice = await botsGet(new Request("http://localhost/api/bots", { headers: { cookie: await sessionCookie("alice") } }));
    const aliceBots = await alice.json();
    expect(aliceBots.bots.some((bot: { name: string }) => bot.name === "AdminOnly")).toBe(false);
  });

  it("blocks non-admin user listing", async () => {
    await createUser({ username: "alice", password: "alice-password-1", role: "user" });
    const response = await usersGet(new Request("http://localhost/api/users", { headers: { cookie: await sessionCookie("alice") } }));
    expect(response.status).toBe(403);
  });

  it("bootstraps the first admin from env", async () => {
    expect(needsSetup()).toBe(false);
    expect(asAdmin(() => true)).toBe(true);
  });
});

describe("first-run setup token", () => {
  it("creates a setup token file when admin env is unset", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "overwatch-setup-"));
    process.env.OVERWATCH_DATA_DIR = dir;
    process.env.OVERWATCH_ENCRYPTION_KEY = "test-overwatch-encryption-key-32chars";
    delete process.env.OVERWATCH_ADMIN_USER;
    delete process.env.OVERWATCH_ADMIN_PASSWORD;
    resetStoreForTests(path.join(dir, "overwatch.sqlite"));
    const state = await bootstrap();
    expect(state.needsSetup).toBe(true);
    expect(fs.existsSync(path.join(dir, "setup-token"))).toBe(true);
  });
});
