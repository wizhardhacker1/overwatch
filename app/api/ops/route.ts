import { withSessionUser } from "@/lib/auth";
import { guardRead } from "@/lib/guard";
import { getOpsSnapshot } from "@/lib/ops";

export async function GET(request: Request) {
  const gate = await guardRead(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, async () => Response.json(await getOpsSnapshot(), { headers: { "cache-control": "no-store" } }));
}
