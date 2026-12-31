import { randomBytes } from "node:crypto";
import { renderSVG } from "uqr";
import { decryptSecret, encryptSecret } from "./crypto-secret";
import { hashPassword, verifyPassword } from "./password";
import { getDb, kvGet, kvSet } from "./store";
import { generateTotpSecret, otpauthUrl, verifyTotp } from "./totp";
import {
  checkPassword,
  clearLoginFailures,
  getUserById,
  hashSessionId,
  loginLocked,
  recordLoginFailure,
  type UserRow,
} from "./users";

export const MFA_PENDING_COOKIE = "ow_mfa";
export const MFA_PENDING_TTL_MS = 5 * 60 * 1000;
const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const RECOVERY_COUNT = 10;

export type MfaPending = {
  userId: string;
  purpose: "login" | "enroll";
};

type MfaUser = UserRow & {
  totp_secret_enc?: string | null;
  totp_pending_enc?: string | null;
  totp_enabled?: number | null;
  totp_last_step?: number | null;
};

function mfaUser(userId: string): MfaUser | undefined {
  return getUserById(userId) as MfaUser | undefined;
}

export function requireMfaForAll(): boolean {
  return kvGet("require_mfa") === "1";
}

export function setRequireMfaForAll(required: boolean) {
  kvSet("require_mfa", required ? "1" : "0");
}

export function userMfaEnabled(userId: string): boolean {
  const user = mfaUser(userId);
  return Boolean(user?.totp_enabled);
}

export function mfaStatus(userId: string) {
  return {
    enabled: userMfaEnabled(userId),
    required: requireMfaForAll(),
    recoveryRemaining: unusedRecoveryCount(userId),
  };
}

function unusedRecoveryCount(userId: string): number {
  const row = getDb()
    .prepare("SELECT COUNT(*) as n FROM mfa_recovery_codes WHERE user_id = ? AND used_at IS NULL")
    .get(userId) as { n: number };
  return Number(row.n);
}

export function createMfaPending(userId: string, purpose: "login" | "enroll"): string {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  getDb().prepare("DELETE FROM mfa_pending WHERE user_id = ?").run(userId);
  getDb()
    .prepare("INSERT INTO mfa_pending(id_hash, user_id, purpose, created_at, expires_at) VALUES(?, ?, ?, ?, ?)")
    .run(hashSessionId(token), userId, purpose, new Date(now).toISOString(), new Date(now + MFA_PENDING_TTL_MS).toISOString());
  return token;
}

export function lookupMfaPending(token: string | undefined): MfaPending | null {
  if (!token) return null;
  const row = getDb()
    .prepare("SELECT user_id, purpose, expires_at FROM mfa_pending WHERE id_hash = ?")
    .get(hashSessionId(token)) as { user_id: string; purpose: "login" | "enroll"; expires_at: string } | undefined;
  if (!row) return null;
  if (Date.parse(row.expires_at) < Date.now()) {
    deleteMfaPending(token);
    return null;
  }
  const user = getUserById(row.user_id);
  if (!user || user.disabled) return null;
  return { userId: row.user_id, purpose: row.purpose };
}

export function deleteMfaPending(token: string | undefined) {
  if (!token) return;
  getDb().prepare("DELETE FROM mfa_pending WHERE id_hash = ?").run(hashSessionId(token));
}

export function mfaCookieHeader(token: string, maxAge = Math.floor(MFA_PENDING_TTL_MS / 1000), secure = false): string {
  return `${MFA_PENDING_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

function qrSvg(otpauth: string): string {
  return renderSVG(otpauth, {
    ecc: "M",
    border: 2,
    pixelSize: 6,
    blackColor: "#0F1112",
    whiteColor: "#FFFFFF",
  });
}

export function startEnrollment(userId: string): { secret: string; otpauthUrl: string; qrSvg: string } {
  const user = mfaUser(userId);
  if (!user) throw new Error("user_missing");
  if (user.totp_enabled) throw new Error("mfa_already_enabled");
  const secret = generateTotpSecret();
  getDb().prepare("UPDATE users SET totp_pending_enc = ? WHERE id = ?").run(encryptSecret(secret), userId);
  const url = otpauthUrl(user.username, secret);
  return { secret, otpauthUrl: url, qrSvg: qrSvg(url) };
}

function randomRecoveryCode(): string {
  const bytes = randomBytes(8);
  let raw = "";
  for (const byte of bytes) raw += RECOVERY_ALPHABET[byte % RECOVERY_ALPHABET.length];
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

export function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

async function replaceRecoveryCodes(userId: string): Promise<string[]> {
  const codes = Array.from({ length: RECOVERY_COUNT }, () => randomRecoveryCode());
  getDb().prepare("DELETE FROM mfa_recovery_codes WHERE user_id = ?").run(userId);
  const insert = getDb().prepare("INSERT INTO mfa_recovery_codes(id, user_id, code_hash, used_at) VALUES(?, ?, ?, NULL)");
  for (const code of codes) {
    insert.run(randomBytes(12).toString("hex"), userId, await hashPassword(normalizeRecoveryCode(code)));
  }
  return codes;
}

export async function confirmEnrollment(userId: string, code: string, ip = "local", now = Date.now()): Promise<string[]> {
  if (mfaLocked(ip, userId)) throw new Error("invalid_code");
  const user = mfaUser(userId);
  if (!user?.totp_pending_enc) throw new Error("mfa_not_started");
  if (user.totp_enabled) throw new Error("mfa_already_enabled");
  const secret = decryptSecret(user.totp_pending_enc);
  if (!secret) throw new Error("mfa_secret_unreadable");
  const step = verifyTotp(secret, code, null, now);
  if (step == null) {
    recordMfaFailure(ip, userId);
    throw new Error("invalid_code");
  }
  clearMfaFailures(ip, userId);
  getDb()
    .prepare("UPDATE users SET totp_secret_enc = ?, totp_pending_enc = NULL, totp_enabled = 1, totp_last_step = ? WHERE id = ?")
    .run(encryptSecret(secret), step, userId);
  return replaceRecoveryCodes(userId);
}

function decryptUserSecret(user: MfaUser): string | null {
  if (!user.totp_secret_enc) return null;
  return decryptSecret(user.totp_secret_enc);
}

export function mfaAttemptKeys(ip: string, userId: string): string[] {
  return [`mfa:${ip}:${userId}`, `mfa:${ip}`, `${ip}:${userId}`];
}

export function mfaLocked(ip: string, userId: string): boolean {
  return mfaAttemptKeys(ip, userId).some((key) => loginLocked(key) || loginLocked(ip));
}

function recordMfaFailure(ip: string, userId: string) {
  for (const key of mfaAttemptKeys(ip, userId)) recordLoginFailure(key);
  recordLoginFailure(ip);
}

function clearMfaFailures(ip: string, userId: string) {
  for (const key of mfaAttemptKeys(ip, userId)) clearLoginFailures(key);
  clearLoginFailures(ip);
}

async function consumeRecoveryCode(userId: string, code: string): Promise<boolean> {
  const normalized = normalizeRecoveryCode(code);
  if (normalized.length < 8) return false;
  const rows = getDb()
    .prepare("SELECT id, code_hash FROM mfa_recovery_codes WHERE user_id = ? AND used_at IS NULL")
    .all(userId) as Array<{ id: string; code_hash: string }>;
  let matchedId: string | null = null;
  for (const row of rows) {
    const ok = await verifyPassword(normalized, row.code_hash);
    if (ok && matchedId == null) matchedId = row.id;
  }
  if (!matchedId) return false;
  getDb().prepare("UPDATE mfa_recovery_codes SET used_at = ? WHERE id = ? AND used_at IS NULL").run(new Date().toISOString(), matchedId);
  return true;
}

export async function verifyMfaCode(
  userId: string,
  code: string,
  ip: string,
  now = Date.now(),
): Promise<boolean> {
  if (mfaLocked(ip, userId)) return false;
  const user = mfaUser(userId);
  if (!user?.totp_enabled) {
    recordMfaFailure(ip, userId);
    return false;
  }
  const secret = decryptUserSecret(user);
  let ok = false;
  if (secret) {
    const step = verifyTotp(secret, code, user.totp_last_step ?? null, now);
    if (step != null) {
      getDb().prepare("UPDATE users SET totp_last_step = ? WHERE id = ?").run(step, userId);
      ok = true;
    }
  }
  if (!ok) ok = await consumeRecoveryCode(userId, code);
  if (!ok) {
    recordMfaFailure(ip, userId);
    return false;
  }
  clearMfaFailures(ip, userId);
  return true;
}

async function requirePasswordAndCode(userId: string, password: string, code: string, ip: string) {
  const user = mfaUser(userId);
  if (!user) throw new Error("user_missing");
  if (!(await checkPassword(user, password))) throw new Error("invalid_credentials");
  if (!(await verifyMfaCode(userId, code, ip))) throw new Error("invalid_code");
}

export async function disableMfa(userId: string, password: string, code: string, ip: string) {
  if (requireMfaForAll()) throw new Error("mfa_required");
  if (!userMfaEnabled(userId)) throw new Error("mfa_not_enabled");
  await requirePasswordAndCode(userId, password, code, ip);
  clearUserMfa(userId);
}

export async function regenerateRecoveryCodes(userId: string, password: string, code: string, ip: string): Promise<string[]> {
  if (!userMfaEnabled(userId)) throw new Error("mfa_not_enabled");
  await requirePasswordAndCode(userId, password, code, ip);
  return replaceRecoveryCodes(userId);
}

export function clearUserMfa(userId: string) {
  getDb()
    .prepare("UPDATE users SET totp_secret_enc = NULL, totp_pending_enc = NULL, totp_enabled = 0, totp_last_step = NULL WHERE id = ?")
    .run(userId);
  getDb().prepare("DELETE FROM mfa_recovery_codes WHERE user_id = ?").run(userId);
  getDb().prepare("DELETE FROM mfa_pending WHERE user_id = ?").run(userId);
}

export function auditMfa(actorId: string | null, targetUserId: string, action: string, detail = "") {
  getDb()
    .prepare("INSERT INTO mfa_audit(id, actor_id, target_user_id, action, detail, created_at) VALUES(?, ?, ?, ?, ?, ?)")
    .run(randomBytes(12).toString("hex"), actorId, targetUserId, action, detail, new Date().toISOString());
}

export function adminResetMfa(actorId: string, targetUserId: string) {
  const target = getUserById(targetUserId);
  if (!target) throw new Error("user_missing");
  clearUserMfa(targetUserId);
  auditMfa(actorId, targetUserId, "admin_reset", target.username);
}

export function listMfaAudit(limit = 40) {
  return getDb()
    .prepare(
      `SELECT mfa_audit.id, mfa_audit.action, mfa_audit.detail, mfa_audit.created_at,
              actor.username as actor, target.username as target
       FROM mfa_audit
       LEFT JOIN users actor ON actor.id = mfa_audit.actor_id
       LEFT JOIN users target ON target.id = mfa_audit.target_user_id
       ORDER BY mfa_audit.created_at DESC LIMIT ?`,
    )
    .all(limit);
}
