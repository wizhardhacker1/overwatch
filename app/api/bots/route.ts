import { withSessionUser } from "@/lib/auth";
import { addBot, approveBot, listBotsPublic, removeBot, renameBot, revokeBotSecret, rotateBotSecret } from "@/lib/bots-admin";
import { guardMutation, guardRead } from "@/lib/guard";
import { getBotStatus, listEvents } from "@/lib/store";

export async function GET(request: Request) {
  const gate = await guardRead(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, () => {
    const bots = listBotsPublic().map((bot) => ({
      ...bot,
      live: getBotStatus(bot.id) ?? null,
      events: listEvents(8, bot.id),
    }));
    return Response.json({ bots }, { headers: { "cache-control": "no-store" } });
  });
}

export async function POST(request: Request) {
  const gate = await guardMutation(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, async () => {
    const body = (await request.json().catch(() => null)) as {
      action?: string;
      id?: string;
      name?: string;
      role?: string;
      githubLogins?: string[];
      branchPrefixes?: string[];
    } | null;
    try {
      if (body?.action === "add") {
        const created = addBot({
          name: body.name ?? "",
          role: body.role,
          githubLogins: body.githubLogins,
          branchPrefixes: body.branchPrefixes,
        });
        return Response.json({ bot: created.bot, secret: created.secret, shownOnce: true });
      }
      if (!body?.id) return Response.json({ error: "missing_id" }, { status: 400 });
      if (body.action === "approve") return Response.json({ bot: approveBot(body.id, body.name) });
      if (body.action === "rename") return Response.json({ bot: renameBot(body.id, body.name ?? "") });
      if (body.action === "remove") {
        removeBot(body.id);
        return Response.json({ ok: true });
      }
      if (body.action === "rotate") {
        const secret = rotateBotSecret(body.id);
        return Response.json({ secret, shownOnce: true });
      }
      if (body.action === "revoke") {
        revokeBotSecret(body.id);
        return Response.json({ ok: true });
      }
      return Response.json({ error: "unknown_action" }, { status: 400 });
    } catch (error) {
      const message = error instanceof Error ? error.message : "bot_error";
      return Response.json({ error: message }, { status: 400 });
    }
  });
}
