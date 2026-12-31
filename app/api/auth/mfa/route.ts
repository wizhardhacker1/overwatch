import {
  cookieHeader,
  issueSession,
  pendingMfaCookieHeader,
  readCookie,
  SESSION_COOKIE,
} from "@/lib/auth";
import { bootstrap, needsSetup } from "@/lib/bootstrap";
import { assertSameOrigin } from "@/lib/csrf";
import { deleteMfaPending, lookupMfaPending, MFA_PENDING_COOKIE, verifyMfaCode } from "@/lib/mfa";
import { clientIp } from "@/lib/public-https";
import { runWithUser } from "@/lib/request-context";
import { getUserById } from "@/lib/users";
import { wizardState } from "@/lib/wizard";

export async function POST(request: Request) {
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;
  await bootstrap();
  if (needsSetup()) {
    return Response.json({ error: "setup_required" }, { status: 409 });
  }
  const pendingToken = readCookie(request, MFA_PENDING_COOKIE);
  const pending = lookupMfaPending(pendingToken);
  if (!pending || pending.purpose !== "login") {
    return Response.json({ error: "mfa_pending_required" }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as { code?: string } | null;
  const ip = clientIp(request);
  const ok = await verifyMfaCode(pending.userId, body?.code ?? "", ip);
  if (!ok) {
    return Response.json({ error: "invalid_code" }, { status: 401 });
  }
  const row = getUserById(pending.userId);
  if (!row || row.disabled) {
    return Response.json({ error: "invalid_code" }, { status: 401 });
  }
  const user = {
    id: row.id,
    username: row.username,
    role: row.role,
    mustChangePassword: Boolean(row.must_change_password),
  };
  deleteMfaPending(pendingToken);
  const token = runWithUser(user, () => issueSession(user, readCookie(request, SESSION_COOKIE)));
  const wizardCompleted = runWithUser(user, () => wizardState().completed);
  const response = Response.json({
    ok: true,
    role: user.role,
    wizardCompleted,
    mustChangePassword: Boolean(user.mustChangePassword),
  });
  response.headers.append("set-cookie", cookieHeader(token));
  response.headers.append("set-cookie", pendingMfaCookieHeader("", 0));
  return response;
}
