import { readFile } from "node:fs/promises";
import path from "node:path";
import { requireUser } from "@/lib/auth";

const ALLOWED = new Set(["USER_GUIDE.md", "ADMIN_GUIDE.md", "METRICS.md"]);

export async function GET(request: Request, context: { params: Promise<{ file: string }> }) {
  const session = await requireUser(request);
  if (session instanceof Response) return session;
  const { file } = await context.params;
  if (!ALLOWED.has(file)) return new Response("Not found", { status: 404 });
  const text = await readFile(path.join(process.cwd(), "docs", file), "utf8");
  return new Response(text, { headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "no-store" } });
}
