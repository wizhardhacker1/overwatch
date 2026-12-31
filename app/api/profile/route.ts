import { cookieHeader, issueSession, readCookie, SESSION_COOKIE, withSessionUser } from "@/lib/auth";
import { guardMutation, guardRead } from "@/lib/guard";
import { mfaStatus } from "@/lib/mfa";
import { getPublicSecrets, saveGithubToken, saveLlmKey, validateGithubToken } from "@/lib/secrets";
import { setUserPassword } from "@/lib/users";

export async function GET(request: Request) {
  const gate = await guardRead(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, () =>
    Response.json(
      {
        user: { username: gate.username, role: gate.role },
        secrets: getPublicSecrets(),
        mfa: mfaStatus(gate.id),
      },
      { headers: { "cache-control": "no-store" } },
    ),
  );
}

export async function POST(request: Request) {
  const gate = await guardMutation(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, async () => {
    const body = (await request.json().catch(() => null)) as {
      githubToken?: string;
      llmKey?: string;
      currentPassword?: string;
      newPassword?: string;
    } | null;
    try {
      if (body?.githubToken) {
        const validated = await validateGithubToken(body.githubToken);
        saveGithubToken(body.githubToken, validated.login);
      }
      if (body?.llmKey) saveLlmKey(body.llmKey);
      if (body?.newPassword) {
        await setUserPassword(gate.id, body.newPassword);
        const token = issueSession(gate, readCookie(request, SESSION_COOKIE));
        const response = Response.json({ ok: true, secrets: getPublicSecrets() });
        response.headers.append("set-cookie", cookieHeader(token));
        return response;
      }
      return Response.json({ ok: true, secrets: getPublicSecrets() });
    } catch {
      return Response.json({ error: "invalid_profile" }, { status: 400 });
    }
  });
}
