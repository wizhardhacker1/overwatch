import { authenticateUser, cookieHeader, issueSession, pendingMfaCookieHeader, readCookie, SESSION_COOKIE } from "@/lib/auth";
import { bootstrap, needsSetup } from "@/lib/bootstrap";
import { assertSameOrigin } from "@/lib/csrf";
import { createMfaPending, requireMfaForAll, userMfaEnabled } from "@/lib/mfa";
import { runWithUser } from "@/lib/request-context";
import { clientIp } from "@/lib/public-https";
import { wizardState } from "@/lib/wizard";

export async function POST(request: Request) {
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;
  await bootstrap();
  if (needsSetup()) {
    return Response.json({ error: "setup_required" }, { status: 409 });
  }
  const ip = clientIp(request);
  const body = (await request.json().catch(() => null)) as { username?: string; password?: string } | null;
  const user = await authenticateUser(body?.username ?? "", body?.password ?? "", ip);
  if (!user) {
    return Response.json({ error: "invalid_credentials" }, { status: 401 });
  }
  if (userMfaEnabled(user.id)) {
    const pending = createMfaPending(user.id, "login");
    const response = Response.json({ ok: true, mfaRequired: true });
    response.headers.append("set-cookie", pendingMfaCookieHeader(pending));
    response.headers.append("set-cookie", cookieHeader("", 0));
    return response;
  }
  if (requireMfaForAll()) {
    const pending = createMfaPending(user.id, "enroll");
    const response = Response.json({ ok: true, mfaEnrollmentRequired: true });
    response.headers.append("set-cookie", pendingMfaCookieHeader(pending));
    response.headers.append("set-cookie", cookieHeader("", 0));
    return response;
  }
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
