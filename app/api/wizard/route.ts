import { withSessionUser } from "@/lib/auth";
import { guardMutation, guardRead } from "@/lib/guard";
import { completeWizard, setWizardStep, testGithubConnection, testLlmConnection, wizardState } from "@/lib/wizard";
import { testBitbucket, testJira } from "@/lib/providers";
import { addBot } from "@/lib/bots-admin";

export async function GET(request: Request) {
  const gate = await guardRead(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, () => Response.json(wizardState(), { headers: { "cache-control": "no-store" } }));
}

export async function POST(request: Request) {
  const gate = await guardMutation(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, async () => {
    try {
    const body = (await request.json().catch(() => null)) as {
      action?: string;
      token?: string;
      provider?: string;
      key?: string;
      botName?: string;
      step?: number;
      user?: string;
      email?: string;
      base?: string;
    } | null;
    if (body?.action === "github") {
      const result = await testGithubConnection(body.token ?? "");
      if (result.ok) setWizardStep(3);
      return Response.json(result, { status: result.ok ? 200 : 400 });
    }
    if (body?.action === "bitbucket") {
      const result = await testBitbucket(body.user ?? "", body.token ?? "");
      return Response.json(result, { status: result.ok ? 200 : 400 });
    }
    if (body?.action === "jira") {
      const result = await testJira(body.email ?? "", body.token ?? "", body.base ?? "");
      return Response.json(result, { status: result.ok ? 200 : 400 });
    }
    if (body?.action === "llm") {
      const result = await testLlmConnection(body.provider ?? "xai", body.key ?? "");
      if (result.ok) setWizardStep(4);
      return Response.json(result, { status: result.ok ? 200 : 400 });
    }
    if (body?.action === "bot" && body.botName) {
      const created = addBot({ name: body.botName });
      return Response.json({ ok: true, bot: created.bot, secret: created.secret, shownOnce: true });
    }
    if (body?.action === "skip" || body?.action === "complete") {
      completeWizard();
      return Response.json({ ok: true, ...wizardState() });
    }
    if (body?.action === "step" && body.step) {
      setWizardStep(body.step);
      return Response.json(wizardState());
    }
    return Response.json({ error: "unknown_action" }, { status: 400 });
    } catch (error) {
      const message = error instanceof Error ? error.message : "save_failed";
      const locked = /database is locked|SQLITE_BUSY/i.test(message);
      return Response.json(
        { error: locked ? "The database is busy. Wait a moment and save again." : "Could not save that credential." },
        { status: locked ? 503 : 500 },
      );
    }
  });
}
