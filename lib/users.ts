import { createHash, randomBytes } from "node:crypto";
import { hashPassword, verifyPassword } from "./password";
import { sanitizeText } from "./safe";
import { getDb } from "./store";
import type { SessionUser } from "./request-context";

export type UserRow = {
  id: string;
  username: string;
  password_hash: string;
  role: "admin" | "user";
  disabled: number;
  created_at: string;
  daily_token_budget?: number | null;
  totp_secret_enc?: string | null;
  totp_pending_enc?: string | null;
  totp_enabled?: number | null;
  totp_last_step?: number | null;
};

export function hashSessionId(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function countUsers(): number {
  const row = getDb().prepare("SELECT COUNT(*) as n FROM users").get() as { n: number };
  return Number(row.n);
}

export function getUserByUsername(username: string): UserRow | undefined {
  return getDb().prepare("SELECT * FROM users WHERE username = ?").get(username) as UserRow | undefined;
}

export function getUserById(id: string): UserRow | undefined {
  return getDb().prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow | undefined;
}

export function listUsers(): Array<Omit<UserRow, "password_hash" | "totp_secret_enc" | "totp_pending_enc">> {
  return getDb()
    .prepare(
      "SELECT id, username, role, disabled, created_at, daily_token_budget, totp_enabled FROM users ORDER BY username ASC",
    )
    .all() as Array<Omit<UserRow, "password_hash" | "totp_secret_enc" | "totp_pending_enc">>;
}

export async function createUser(input: {
  username: string;
  password: string;
  role: "admin" | "user";
}): Promise<SessionUser> {
  const username = sanitizeText(input.username, 40).toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new Error("invalid_username");
  if (input.password.length < 10) throw new Error("password_too_short");
  if (getUserByUsername(username)) throw new Error("user_exists");
  const id = randomBytes(12).toString("hex");
  const password_hash = await hashPassword(input.password);
  getDb()
    .prepare("INSERT INTO users(id, username, password_hash, role, disabled, created_at) VALUES(?, ?, ?, ?, 0, ?)")
    .run(id, username, password_hash, input.role, new Date().toISOString());
  return { id, username, role: input.role };
}

export function setUserDisabled(id: string, disabled: boolean) {
  getDb().prepare("UPDATE users SET disabled = ? WHERE id = ?").run(disabled ? 1 : 0, id);
  if (disabled) getDb().prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
}

export async function setUserPassword(id: string, password: string) {
  if (password.length < 10) throw new Error("password_too_short");
  const password_hash = await hashPassword(password);
  getDb().prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(password_hash, id);
  getDb().prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
}

export async function checkPassword(user: UserRow, password: string): Promise<boolean> {
  return verifyPassword(password, user.password_hash);
}

export function createSession(userId: string, ttlMs = 12 * 60 * 60 * 1000): string {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  getDb()
    .prepare("INSERT INTO sessions(id_hash, user_id, created_at, expires_at) VALUES(?, ?, ?, ?)")
    .run(hashSessionId(token), userId, new Date(now).toISOString(), new Date(now + ttlMs).toISOString());
  return token;
}

export function deleteSession(token: string) {
  getDb().prepare("DELETE FROM sessions WHERE id_hash = ?").run(hashSessionId(token));
}

export function deleteUserSessions(userId: string) {
  getDb().prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
}

export function lookupSession(token: string | undefined): SessionUser | null {
  if (!token) return null;
  const row = getDb()
    .prepare(
      `SELECT users.id, users.username, users.role, users.disabled, sessions.expires_at
       FROM sessions JOIN users ON users.id = sessions.user_id
       WHERE sessions.id_hash = ?`,
    )
    .get(hashSessionId(token)) as
    | { id: string; username: string; role: "admin" | "user"; disabled: number; expires_at: string }
    | undefined;
  if (!row || row.disabled) return null;
  if (Date.parse(row.expires_at) < Date.now()) {
    deleteSession(token);
    return null;
  }
  return { id: row.id, username: row.username, role: row.role };
}

export function recordLoginFailure(key: string, now = Date.now()) {
  const row = getDb().prepare("SELECT * FROM login_guard WHERE key = ?").get(key) as
    | { failures: number; locked_until: string | null }
    | undefined;
  const failures = (row?.failures ?? 0) + 1;
  const backoffMs = Math.min(60 * 60_000, 15_000 * 2 ** Math.max(0, failures - 5));
  const lockedUntil = failures >= 5 ? new Date(now + backoffMs).toISOString() : null;
  getDb()
    .prepare(
      `INSERT INTO login_guard(key, failures, locked_until, updated_at) VALUES(?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET failures = excluded.failures, locked_until = excluded.locked_until, updated_at = excluded.updated_at`,
    )
    .run(key, failures, lockedUntil, new Date(now).toISOString());
}

export function clearLoginFailures(key: string) {
  getDb().prepare("DELETE FROM login_guard WHERE key = ?").run(key);
}

export function loginLocked(key: string, now = Date.now()): boolean {
  const row = getDb().prepare("SELECT locked_until FROM login_guard WHERE key = ?").get(key) as
    | { locked_until: string | null }
    | undefined;
  return Boolean(row?.locked_until && Date.parse(row.locked_until) > now);
}
