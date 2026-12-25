import { randomBytes } from "node:crypto";
import { withSessionUser } from "@/lib/auth";
import { guardMutation, guardRead } from "@/lib/guard";
import { runProbe } from "@/lib/ops";
import { sanitizeText } from "@/lib/safe";
import { assertPublicProbeUrl } from "@/lib/ssrf";
import { getDb } from "@/lib/store";
import { requireUserId } from "@/lib/request-context";

export async function GET(request: Request) {
  const gate = await guardRead(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, () => {
    const probes = getDb().prepare("SELECT id, name, url FROM health_probes WHERE user_id = ?").all(requireUserId());
    return Response.json({ probes }, { headers: { "cache-control": "no-store" } });
  });
}

export async function POST(request: Request) {
  const gate = await guardMutation(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, async () => {
    const body = (await request.json().catch(() => null)) as { action?: string; name?: string; url?: string; id?: string } | null;
    try {
      if (body?.action === "probe" && body.url) {
        return Response.json(await runProbe(body.url));
      }
      const url = (await assertPublicProbeUrl(body?.url ?? "")).toString();
      const id = randomBytes(6).toString("hex");
      getDb()
        .prepare("INSERT INTO health_probes(id, user_id, name, url, created_at) VALUES(?, ?, ?, ?, ?)")
        .run(id, requireUserId(), sanitizeText(body?.name, 60) || "probe", url, new Date().toISOString());
      return Response.json({ ok: true, id });
    } catch {
      return Response.json({ error: "Probe URL blocked or invalid. Use a public https URL." }, { status: 400 });
    }
  });
}
