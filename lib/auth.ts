import { isProduction } from "./env";
import { publicHttpsEnabled } from "./public-https";
import { runWithUser, type SessionUser } from "./request-context";
import {
  checkPassword,
  clearLoginFailures,
  createSession,
  deleteSession,
  getUserByUsername,
  loginLocked,
  lookupSession,
  recordLoginFailure,
} from "./users";

export const SESSION_COOKIE = "ow_session";
export { MFA_PENDING_COOKIE } from "./mfa";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: isProduction() || publicHttpsEnabled(),
    sameSite: "strict" as const,
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  };
}

export function readCookie(request: Request, name: string): string | undefined {
  const cookie = request.headers.get("cookie") ?? "";
  const match = cookie.split(/;\s*/).find((part) => part.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : undefined;
}

export function cookieHeader(token: string, maxAge = sessionCookieOptions().maxAge): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${maxAge}${sessionCookieOptions().secure ? "; Secure" : ""}`;
}

export function pendingMfaCookieHeader(token: string, maxAge = 300): string {
  return `ow_mfa=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${maxAge}${sessionCookieOptions().secure ? "; Secure" : ""}`;
}

export async function readSessionFromRequest(request: Request): Promise<SessionUser | null> {
  return lookupSession(readCookie(request, SESSION_COOKIE));
}

export async function requireUser(request: Request): Promise<Response | SessionUser> {
  const session = await readSessionFromRequest(request);
  if (!session) {
    return Response.json({ error: "unauthorized" }, { status: 401, headers: { "cache-control": "no-store" } });
  }
  return session;
}

export async function requireAdmin(request: Request): Promise<Response | SessionUser> {
  const session = await requireUser(request);
  if (session instanceof Response) return session;
  if (session.role !== "admin") {
    return Response.json({ error: "forbidden" }, { status: 403, headers: { "cache-control": "no-store" } });
  }
  return session;
}

export async function authenticateUser(username: string, password: string, ip: string): Promise<SessionUser | null> {
  const key = `${ip}:${username.toLowerCase()}`;
  if (loginLocked(key) || loginLocked(ip)) return null;
  const user = getUserByUsername(username.toLowerCase());
  const dummyHash = "$2a$12$abcdefghijklmnopqrstuuJ8kYqzqYqzqYqzqYqzqYqzqYqzqYqzqYq";
  const ok = user && !user.disabled ? await checkPassword(user, password) : await checkPassword({ password_hash: dummyHash } as never, password).catch(() => false);
  if (!user || user.disabled || !ok) {
    recordLoginFailure(key);
    recordLoginFailure(ip);
    return null;
  }
  clearLoginFailures(key);
  clearLoginFailures(ip);
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    mustChangePassword: Boolean(user.must_change_password),
  };
}

export function issueSession(user: SessionUser, previousToken?: string): string {
  if (previousToken) deleteSession(previousToken);
  return createSession(user.id);
}

export function revokeSession(token: string | undefined) {
  if (token) deleteSession(token);
}

export function withSessionUser<T>(user: SessionUser, fn: () => T): T {
  return runWithUser(user, fn);
}

export function resetLoginRateLimit() {
  // login_guard lives in SQLite and is reset with the test database
}
