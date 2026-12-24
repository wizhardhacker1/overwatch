import { withSessionUser } from "@/lib/auth";
import { guardMutation, guardRead } from "@/lib/guard";
import { publicProviderSecrets, testBitbucket, testJira } from "@/lib/providers";
import { getPublicSecrets } from "@/lib/secrets";

export async function GET(request: Request) {
  const gate = await guardRead(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, () =>
    Response.json({ github: getPublicSecrets(), ...publicProviderSecrets() }, { headers: { "cache-control": "no-store" } }),
  );
}

export async function POST(request: Request) {
  const gate = await guardMutation(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, async () => {
    const body = (await request.json().catch(() => null)) as {
      action?: string;
      user?: string;
      token?: string;
      email?: string;
      base?: string;
    } | null;
    try {
      if (body?.action === "bitbucket") {
        const result = await testBitbucket(body.user ?? "", body.token ?? "");
        return Response.json(result, { status: result.ok ? 200 : 400 });
      }
      if (body?.action === "jira") {
        const result = await testJira(body.email ?? "", body.token ?? "", body.base ?? "");
        return Response.json(result, { status: result.ok ? 200 : 400 });
      }
      return Response.json({ error: "unknown_action" }, { status: 400 });
    } catch {
      return Response.json({ error: "invalid_integration" }, { status: 400 });
    }
  });
}
