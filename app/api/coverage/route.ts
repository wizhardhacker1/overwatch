import { withSessionUser } from "@/lib/auth";
import { guardMutation, guardRead } from "@/lib/guard";
import { requireUserId } from "@/lib/request-context";
import { sanitizeText } from "@/lib/safe";
import { getDb } from "@/lib/store";

export async function GET(request: Request) {
  const gate = await guardRead(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, () => {
    const rows = getDb().prepare("SELECT repo, coverage, uploaded_at FROM coverage_uploads WHERE user_id = ?").all(requireUserId());
    return Response.json({ coverage: rows }, { headers: { "cache-control": "no-store" } });
  });
}

export async function POST(request: Request) {
  const gate = await guardMutation(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, async () => {
    const body = (await request.json().catch(() => null)) as { repo?: string; coverage?: number } | null;
    const repo = sanitizeText(body?.repo, 100);
    const coverage = Number(body?.coverage);
    if (!repo || !Number.isFinite(coverage) || coverage < 0 || coverage > 100) {
      return Response.json({ error: "invalid_coverage" }, { status: 400 });
    }
    getDb()
      .prepare(
        `INSERT INTO coverage_uploads(user_id, repo, coverage, uploaded_at) VALUES(?, ?, ?, ?)
         ON CONFLICT(user_id, repo) DO UPDATE SET coverage = excluded.coverage, uploaded_at = excluded.uploaded_at`,
      )
      .run(requireUserId(), repo, coverage, new Date().toISOString());
    return Response.json({ ok: true });
  });
}
