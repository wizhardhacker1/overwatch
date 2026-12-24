import { withSessionUser } from "@/lib/auth";
import { getUtilization } from "@/lib/dashboard";
import { guardRead } from "@/lib/guard";

export async function GET(request: Request) {
  const gate = await guardRead(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, async () => Response.json(await getUtilization(gate.role), { headers: { "cache-control": "no-store" } }));
}
