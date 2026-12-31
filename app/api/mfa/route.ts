import {
  cookieHeader,
  issueSession,
  pendingMfaCookieHeader,
  readCookie,
  readSessionFromRequest,
  SESSION_COOKIE,
} from "@/lib/auth";
import { bootstrap } from "@/lib/bootstrap";
import { assertSameOrigin } from "@/lib/csrf";
import {
  confirmEnrollment,
  deleteMfaPending,
  disableMfa,
  lookupMfaPending,
  MFA_PENDING_COOKIE,
  mfaStatus,
  regenerateRecoveryCodes,
  startEnrollment,
} from "@/lib/mfa";
import { clientIp } from "@/lib/public-https";
import { runWithUser } from "@/lib/request-context";
import { getUserById } from "@/lib/users";
import { wizardState } from "@/lib/wizard";

async function resolveActor(request: Request): Promise<
  | {
      user: { id: string; username: string; role: "admin" | "user"; mustChangePassword?: boolean };
      pendingToken?: string;
      enrollPending: boolean;
    }
  | Response
> {
  const session = await readSessionFromRequest(request);
  if (session) return { user: session, enrollPending: false };
  const pendingToken = readCookie(request, MFA_PENDING_COOKIE);
  const pending = lookupMfaPending(pendingToken);
  if (!pending || pending.purpose !== "enroll") {
    return Response.json({ error: "unauthorized" }, { status: 401, headers: { "cache-control": "no-store" } });
  }
  const row = getUserById(pending.userId);
  if (!row || row.disabled) {
    return Response.json({ error: "unauthorized" }, { status: 401, headers: { "cache-control": "no-store" } });
  }
  return {
    user: { id: row.id, username: row.username, role: row.role, mustChangePassword: Boolean(row.must_change_password) },
    pendingToken,
    enrollPending: true,
  };
}

export async function GET(request: Request) {
  await bootstrap();
  const session = await readSessionFromRequest(request);
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401, headers: { "cache-control": "no-store" } });
  return Response.json(mfaStatus(session.id), { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;
  await bootstrap();
  const actor = await resolveActor(request);
  if (actor instanceof Response) return actor;
  const body = (await request.json().catch(() => null)) as {
    action?: string;
    code?: string;
    password?: string;
  } | null;
  const ip = clientIp(request);
  try {
    if (body?.action === "enroll") {
      const started = startEnrollment(actor.user.id);
      return Response.json(started, { headers: { "cache-control": "no-store" } });
    }
    if (body?.action === "confirm") {
      const recoveryCodes = await confirmEnrollment(actor.user.id, body.code ?? "", ip);
      if (actor.enrollPending) {
        deleteMfaPending(actor.pendingToken);
        const token = runWithUser(actor.user, () => issueSession(actor.user, readCookie(request, SESSION_COOKIE)));
        const wizardCompleted = runWithUser(actor.user, () => wizardState().completed);
        const response = Response.json({
          ok: true,
          recoveryCodes,
          wizardCompleted,
          role: actor.user.role,
          mustChangePassword: Boolean(actor.user.mustChangePassword),
        });
        response.headers.append("set-cookie", cookieHeader(token));
        response.headers.append("set-cookie", pendingMfaCookieHeader("", 0));
        return response;
      }
      return Response.json({ ok: true, recoveryCodes, status: mfaStatus(actor.user.id) });
    }
    if (actor.enrollPending) {
      return Response.json({ error: "enrollment_required" }, { status: 403 });
    }
    if (body?.action === "disable") {
      await disableMfa(actor.user.id, body.password ?? "", body.code ?? "", ip);
      return Response.json({ ok: true, status: mfaStatus(actor.user.id) });
    }
    if (body?.action === "regenerate") {
      const recoveryCodes = await regenerateRecoveryCodes(actor.user.id, body.password ?? "", body.code ?? "", ip);
      return Response.json({ ok: true, recoveryCodes, status: mfaStatus(actor.user.id) });
    }
    return Response.json({ error: "unknown_action" }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "invalid_mfa";
    const status = message === "invalid_credentials" || message === "invalid_code" ? 401 : 400;
    return Response.json({ error: message }, { status });
  }
}
