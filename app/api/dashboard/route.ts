import { withSessionUser } from "@/lib/auth";
import { getDashboardSnapshot } from "@/lib/dashboard";
import { guardRead } from "@/lib/guard";

export async function GET(request: Request) {
  const gate = await guardRead(request);
  if (gate instanceof Response) return gate;
  const data = await withSessionUser(gate, () => getDashboardSnapshot());
  return Response.json(data, { headers: { "cache-control": "no-store" } });
}
