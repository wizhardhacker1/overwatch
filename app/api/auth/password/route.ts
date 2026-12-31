import { cookieHeader, issueSession, readCookie, SESSION_COOKIE } from "@/lib/auth";
import { guardPasswordChange } from "@/lib/guard";
import { checkPassword, getUserById, setUserPassword } from "@/lib/users";

export async function POST(request: Request) {
  const gate = await guardPasswordChange(request);
  if (gate instanceof Response) return gate;
  const body = (await request.json().catch(() => null)) as { currentPassword?: string; newPassword?: string } | null;
  const user = getUserById(gate.id);
  if (!user || !(await checkPassword(user, body?.currentPassword ?? ""))) {
    return Response.json({ error: "invalid_credentials" }, { status: 401 });
  }
  try {
    await setUserPassword(gate.id, body?.newPassword ?? "", false);
  } catch {
    return Response.json({ error: "password_too_short" }, { status: 400 });
  }
  const token = issueSession(gate, readCookie(request, SESSION_COOKIE));
  const response = Response.json({ ok: true });
  response.headers.append("set-cookie", cookieHeader(token));
  return response;
}
