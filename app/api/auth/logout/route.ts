import { cookieHeader, readCookie, revokeSession, SESSION_COOKIE } from "@/lib/auth";
import { guardPasswordChange } from "@/lib/guard";

export async function POST(request: Request) {
  const gate = await guardPasswordChange(request);
  if (gate instanceof Response) return gate;
  revokeSession(readCookie(request, SESSION_COOKIE));
  const response = Response.json({ ok: true });
  response.headers.append("set-cookie", cookieHeader("", 0));
  return response;
}
