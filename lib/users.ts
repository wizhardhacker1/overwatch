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
  must_change_password?: number | null;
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
      "SELECT id, username, role, disabled, created_at, daily_token_budget, totp_enabled, must_change_password FROM users ORDER BY username ASC",
    )
    .all() as Array<Omit<UserRow, "password_hash" | "totp_secret_enc" | "totp_pending_enc">>;
}

export function countAdmins(): number {
  const row = getDb().prepare("SELECT COUNT(*) as n FROM users WHERE role = 'admin'").get() as { n: number };
  return Number(row.n);
}

export function auditAdmin(actorId: string | null, targetUserId: string | null, action: string, detail = "") {
  getDb()
    .prepare("INSERT INTO admin_audit(id, actor_id, target_user_id, action, detail, created_at) VALUES(?, ?, ?, ?, ?, ?)")
    .run(randomBytes(12).toString("hex"), actorId, targetUserId, action, detail, new Date().toISOString());
}

export function listAdminAudit(limit = 40) {
  return getDb()
    .prepare(
      `SELECT admin_audit.id, admin_audit.action, admin_audit.detail, admin_audit.created_at,
              actor.username as actor, target.username as target
       FROM admin_audit
       LEFT JOIN users actor ON actor.id = admin_audit.actor_id
       LEFT JOIN users target ON target.id = admin_audit.target_user_id
       ORDER BY admin_audit.created_at DESC LIMIT ?`,
    )
    .all(limit);
}

export async function createUser(input: {
  username: string;
  password: string;
  role: "admin" | "user";
  mustChangePassword?: boolean;
}): Promise<SessionUser> {
  const username = sanitizeText(input.username, 40).toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new Error("invalid_username");
  if (input.password.length < 10) throw new Error("password_too_short");
  if (getUserByUsername(username)) throw new Error("user_exists");
  const id = randomBytes(12).toString("hex");
  const password_hash = await hashPassword(input.password);
  const mustChange = input.mustChangePassword ? 1 : 0;
  getDb()
    .prepare(
      "INSERT INTO users(id, username, password_hash, role, disabled, created_at, must_change_password) VALUES(?, ?, ?, ?, 0, ?, ?)",
    )
    .run(id, username, password_hash, input.role, new Date().toISOString(), mustChange);
  return { id, username, role: input.role, mustChangePassword: Boolean(mustChange) };
}

export function setUserDisabled(id: string, disabled: boolean) {
  getDb().prepare("UPDATE users SET disabled = ? WHERE id = ?").run(disabled ? 1 : 0, id);
  if (disabled) getDb().prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
}

export async function setUserPassword(id: string, password: string, mustChangePassword = false) {
  if (password.length < 10) throw new Error("password_too_short");
  const password_hash = await hashPassword(password);
  getDb()
    .prepare("UPDATE users SET password_hash = ?, must_change_password = ? WHERE id = ?")
    .run(password_hash, mustChangePassword ? 1 : 0, id);
  getDb().prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
}

export function generateTemporaryPassword(): string {
  return randomBytes(12).toString("base64url");
}

export function deleteUserAccount(actorId: string, targetId: string, confirmUsername: string) {
  if (actorId === targetId) throw new Error("cannot_delete_self");
  const target = getUserById(targetId);
  if (!target) throw new Error("user_missing");
  if (target.username !== confirmUsername.trim().toLowerCase()) throw new Error("confirm_mismatch");
  if (target.role === "admin" && countAdmins() <= 1) throw new Error("last_admin");
  const db = getDb();
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(targetId);
    db.prepare("DELETE FROM user_secrets WHERE user_id = ?").run(targetId);
    db.prepare("DELETE FROM mfa_recovery_codes WHERE user_id = ?").run(targetId);
    db.prepare("DELETE FROM mfa_pending WHERE user_id = ?").run(targetId);
    db.prepare("DELETE FROM user_kv WHERE user_id = ?").run(targetId);
    db.prepare("DELETE FROM health_probes WHERE user_id = ?").run(targetId);
    db.prepare("DELETE FROM incidents WHERE user_id = ?").run(targetId);
    db.prepare("DELETE FROM coverage_uploads WHERE user_id = ?").run(targetId);
    db.prepare("DELETE FROM roadmap_items WHERE user_id = ?").run(targetId);
    db.prepare("DELETE FROM project_members WHERE user_id = ?").run(targetId);
    db.prepare("DELETE FROM project_votes WHERE user_id = ?").run(targetId);
    db.prepare("UPDATE projects SET owner_id = ? WHERE owner_id = ?").run(actorId, targetId);
    db.prepare("DELETE FROM bots WHERE user_id = ?").run(targetId);
    db.prepare("DELETE FROM bot_status WHERE user_id = ?").run(targetId);
    db.prepare("DELETE FROM bot_usage WHERE user_id = ?").run(targetId);
    db.prepare("DELETE FROM events WHERE user_id = ?").run(targetId);
    db.prepare("DELETE FROM llm_usage WHERE user_id = ?").run(targetId);
    db.prepare("DELETE FROM cicd_templates WHERE user_id = ?").run(targetId);
    db.prepare("DELETE FROM cicd_rollouts WHERE user_id = ?").run(targetId);
    db.prepare("DELETE FROM cicd_gitops WHERE user_id = ?").run(targetId);
    db.prepare("DELETE FROM cicd_gates WHERE user_id = ?").run(targetId);
    db.prepare("DELETE FROM cicd_promotions WHERE user_id = ?").run(targetId);
    db.prepare("DELETE FROM cicd_audit WHERE user_id = ?").run(targetId);
    db.prepare("DELETE FROM cicd_flaky WHERE user_id = ?").run(targetId);
    db.prepare("DELETE FROM cicd_sync_log WHERE user_id = ?").run(targetId);
    db.prepare("DELETE FROM users WHERE id = ?").run(targetId);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  auditAdmin(actorId, targetId, "user_delete", target.username);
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
      `SELECT users.id, users.username, users.role, users.disabled, users.must_change_password, sessions.expires_at
       FROM sessions JOIN users ON users.id = sessions.user_id
       WHERE sessions.id_hash = ?`,
    )
    .get(hashSessionId(token)) as
    | {
        id: string;
        username: string;
        role: "admin" | "user";
        disabled: number;
        must_change_password: number | null;
        expires_at: string;
      }
    | undefined;
  if (!row || row.disabled) return null;
  if (Date.parse(row.expires_at) < Date.now()) {
    deleteSession(token);
    return null;
  }
  return {
    id: row.id,
    username: row.username,
    role: row.role,
    mustChangePassword: Boolean(row.must_change_password),
  };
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
