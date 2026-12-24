import { handleWebhook } from "@/lib/webhook";

export async function POST(request: Request) {
  return handleWebhook(request);
}
