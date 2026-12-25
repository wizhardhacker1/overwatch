import { cookieHeader, issueSession } from "@/lib/auth";
import { bootstrap, consumeSetupToken, needsSetup, readSetupToken } from "@/lib/bootstrap";
import { assertSameOrigin } from "@/lib/csrf";
import { secretsEqual } from "@/lib/crypto-secret";
import { runWithUser } from "@/lib/request-context";
import { createUser } from "@/lib/users";

export async function GET() {
  await bootstrap();
  return Response.json({ needsSetup: needsSetup() }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;
  await bootstrap();
  if (!needsSetup()) return Response.json({ error: "already_setup" }, { status: 409 });
  const body = (await request.json().catch(() => null)) as { token?: string; username?: string; password?: string } | null;
  const expected = readSetupToken();
  if (!expected || !body?.token || !secretsEqual(body.token, expected)) {
    return Response.json({ error: "invalid_setup" }, { status: 401 });
  }
  try {
    const user = await createUser({ username: body.username ?? "", password: body.password ?? "", role: "admin" });
    consumeSetupToken();
    const session = runWithUser(user, () => issueSession(user));
    const response = Response.json({ ok: true });
    response.headers.append("set-cookie", cookieHeader(session));
    return response;
  } catch {
    return Response.json({ error: "invalid_setup" }, { status: 400 });
  }
}
