import { cookieHeader, readCookie, revokeSession, SESSION_COOKIE } from "@/lib/auth";
import { guardMutation } from "@/lib/guard";

export async function POST(request: Request) {
  const gate = await guardMutation(request);
  if (gate instanceof Response) return gate;
  revokeSession(readCookie(request, SESSION_COOKIE));
  const response = Response.json({ ok: true });
  response.headers.append("set-cookie", cookieHeader("", 0));
  return response;
}
