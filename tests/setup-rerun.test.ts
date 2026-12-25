import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { bootstrap } from "../lib/bootstrap";
import { resetAdminPassword, syncAdminPasswordIfRequested } from "../lib/admin-reset";
import { hashPassword } from "../lib/password";
import { authenticateUser } from "../lib/auth";
import { createSession, getUserByUsername, lookupSession } from "../lib/users";
import { setupTestEnv } from "./helpers";

const script = path.join(process.cwd(), "overwatch-setup.sh");

function runInteractive(envFile: string, answers: string) {
  return execFileSync("bash", [script], {
    encoding: "utf8",
    input: answers,
    env: {
      ...process.env,
      OVERWATCH_ENV_FILE: envFile,
      OVERWATCH_SETUP_SKIP_COMPOSE: "1",
      OVERWATCH_SETUP_FORCE_INTERACTIVE: "1",
    },
  });
}

describe("setup rerun", () => {
  it("updates an existing admin password and keeps special characters", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ow-rerun-"));
    const envFile = path.join(dir, ".env");
    execFileSync("bash", [script], {
      env: { ...process.env, OVERWATCH_ENV_FILE: envFile, OVERWATCH_SETUP_SKIP_COMPOSE: "1", OVERWATCH_SETUP_NONINTERACTIVE: "1" },
    });
    const before = fs.readFileSync(envFile, "utf8");
    const key = before.split("\n").find((line) => line.startsWith("OVERWATCH_ENCRYPTION_KEY="));
    const nextPassword = "new-pass&word=1!";
    runInteractive(envFile, ["K", "U", nextPassword, nextPassword, "K", "K", "N"].join("\n"));
    const after = fs.readFileSync(envFile, "utf8");
    expect(after.split("\n").find((line) => line.startsWith("OVERWATCH_ADMIN_PASSWORD="))).toBe(`OVERWATCH_ADMIN_PASSWORD=${nextPassword}`);
    expect(after.split("\n").find((line) => line.startsWith("OVERWATCH_ENCRYPTION_KEY="))).toBe(key);
    expect(fs.statSync(envFile).mode & 0o777).toBe(0o600);
  });
});

describe("reset admin", () => {
  it("resets the database password and revokes sessions", async () => {
    await setupTestEnv();
    const user = getUserByUsername("admin")!;
    const token = createSession(user.id);
    process.env.OVERWATCH_ADMIN_PASSWORD = "replacement-password";
    await resetAdminPassword();
    expect(lookupSession(token)).toBeNull();
    expect(await authenticateUser("admin", "replacement-password", "local")).toBeTruthy();
    expect(await authenticateUser("admin", "correct-horse-battery", "local")).toBeNull();
    const stored = getUserByUsername("admin")!;
    expect(stored.password_hash.startsWith("$argon2id$")).toBe(true);
  });

  it("syncs the env password only when OVERWATCH_ADMIN_SYNC=1", async () => {
    await setupTestEnv();
    process.env.OVERWATCH_ADMIN_PASSWORD = "synced-password-1";
    expect(await syncAdminPasswordIfRequested()).toBe(false);
    expect(await authenticateUser("admin", "correct-horse-battery", "local")).toBeTruthy();
    process.env.OVERWATCH_ADMIN_SYNC = "1";
    expect(await syncAdminPasswordIfRequested()).toBe(true);
    expect(await authenticateUser("admin", "synced-password-1", "local")).toBeTruthy();
    delete process.env.OVERWATCH_ADMIN_SYNC;
  });

  it("runs the container reset script against the sqlite file", async () => {
    const dir = await setupTestEnv();
    const user = getUserByUsername("admin")!;
    const token = createSession(user.id);
    execFileSync("node", ["scripts/reset-admin.mjs"], {
      env: {
        ...process.env,
        OVERWATCH_DATA_DIR: dir,
        OVERWATCH_ADMIN_USER: "admin",
        OVERWATCH_ADMIN_PASSWORD: "script-reset-password",
      },
    });
    expect(lookupSession(token)).toBeNull();
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(path.join(dir, "overwatch.sqlite"));
    const row = db.prepare("SELECT password_hash FROM users WHERE username = ?").get("admin") as { password_hash: string };
    expect(row.password_hash.startsWith("$argon2id$")).toBe(true);
    expect(await hashPassword("unused-check-12")).toMatch(/^\$argon2id\$/);
    await bootstrap();
  });
});
