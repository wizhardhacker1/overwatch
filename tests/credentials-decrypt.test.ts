import { beforeEach, describe, expect, it } from "vitest";
import { GET as dashboardGet } from "../app/api/dashboard/route";
import { fetchGithubSnapshot } from "../lib/github";
import { CREDENTIALS_UNREADABLE, saveGithubToken, storedCredentialsUnreadable } from "../lib/secrets";
import { asAdmin, sessionCookie, setupTestEnv } from "./helpers";

describe("undecryptable stored credentials", () => {
  beforeEach(async () => {
    await setupTestEnv();
  });

  it("shows a decrypt error instead of sample data, and a new save overwrites the old secret", async () => {
    asAdmin(() => saveGithubToken("ghp_original_token", "wizhardhacker1"));
    process.env.OVERWATCH_ENCRYPTION_KEY = "rotated-overwatch-encryption-key-32ch";
    expect(asAdmin(() => storedCredentialsUnreadable())).toBe(true);
    const snapshot = await asAdmin(() => fetchGithubSnapshot());
    expect(snapshot.source).toBe("error");
    expect(snapshot.warnings[0]).toBe(CREDENTIALS_UNREADABLE);

    const cookie = await sessionCookie();
    const response = await dashboardGet(new Request("http://localhost/api/dashboard", { headers: { cookie } }));
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.source).toBe("error");
    expect(json.warnings[0]).toMatch(/can't be decrypted/);

    asAdmin(() => saveGithubToken("ghp_replacement_token", "wizhardhacker1"));
    expect(asAdmin(() => storedCredentialsUnreadable())).toBe(false);
  });
});
