import { recordCoverageUpload } from "@/lib/coverage";
import { runWithUser } from "@/lib/request-context";
import { authenticateSignedBot } from "@/lib/webhook";

export async function POST(request: Request) {
  const auth = await authenticateSignedBot(request, { approvedOnly: true });
  if (auth instanceof Response) return auth;
  return runWithUser(auth.user, () => recordCoverageUpload(auth.body.repo, auth.body.coverage));
}
