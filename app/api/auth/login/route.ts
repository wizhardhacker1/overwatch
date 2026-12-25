import { authenticateUser, cookieHeader, issueSession, readCookie, SESSION_COOKIE } from "@/lib/auth";
import { bootstrap, needsSetup } from "@/lib/bootstrap";
import { assertSameOrigin } from "@/lib/csrf";
import { runWithUser } from "@/lib/request-context";
import { wizardState } from "@/lib/wizard";

export async function POST(request: Request) {
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;
  await bootstrap();
  if (needsSetup()) {
    return Response.json({ error: "setup_required" }, { status: 409 });
  }
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const body = (await request.json().catch(() => null)) as { username?: string; password?: string } | null;
  const user = await authenticateUser(body?.username ?? "", body?.password ?? "", ip);
  if (!user) {
    return Response.json({ error: "invalid_credentials" }, { status: 401 });
  }
  const token = runWithUser(user, () => issueSession(user, readCookie(request, SESSION_COOKIE)));
  const wizardCompleted = runWithUser(user, () => wizardState().completed);
  const response = Response.json({ ok: true, role: user.role, wizardCompleted });
  response.headers.append("set-cookie", cookieHeader(token));
  return response;
}
