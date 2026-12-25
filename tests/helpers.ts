import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resetStoreForTests } from "../lib/store";
import { cacheClear } from "../lib/cache";
import { bootstrap } from "../lib/bootstrap";
import { createSession, getUserByUsername } from "../lib/users";
import { runWithUser } from "../lib/request-context";
import { SESSION_COOKIE } from "../lib/auth";

export async function setupTestEnv() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "overwatch-"));
  process.env.OVERWATCH_DATA_DIR = dir;
  process.env.OVERWATCH_ENCRYPTION_KEY = "test-overwatch-encryption-key-32chars";
  process.env.SESSION_SECRET = "test-session-secret-value-32chars!!";
  process.env.OVERWATCH_ADMIN_USER = "admin";
  process.env.OVERWATCH_ADMIN_PASSWORD = "correct-horse-battery";
  process.env.ENROLLMENT_SECRET = "enroll-secret";
  process.env.OVERWATCH_SAMPLE_DATA = "1";
  Object.assign(process.env, { NODE_ENV: "test" });
  delete process.env.XAI_API_KEY;
  delete process.env.LLM_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  resetStoreForTests(path.join(dir, "overwatch.sqlite"));
  cacheClear();
  await bootstrap();
  return dir;
}

export function adminUser() {
  const user = getUserByUsername("admin");
  if (!user) throw new Error("admin missing");
  return { id: user.id, username: user.username, role: user.role };
}

export function asAdmin<T>(fn: () => T): T {
  return runWithUser(adminUser(), fn);
}

export async function sessionCookie(username = "admin"): Promise<string> {
  const user = getUserByUsername(username);
  if (!user) throw new Error("user missing");
  const token = createSession(user.id);
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}`;
}
