import { withSessionUser } from "@/lib/auth";
import { guardMutation, guardRead } from "@/lib/guard";
import { prepareChat, type ChatTurn } from "@/lib/llm/chat";
import { chatEnabled } from "@/lib/llm/settings";

export async function GET(request: Request) {
  const session = await guardRead(request);
  if (session instanceof Response) return session;
  return withSessionUser(session, () => Response.json({ enabled: chatEnabled() }, { headers: { "cache-control": "no-store" } }));
}

export async function POST(request: Request) {
  const gate = await guardMutation(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, async () => {
    const body = (await request.json().catch(() => null)) as { question?: string; history?: ChatTurn[] } | null;
    const result = await prepareChat({ question: body?.question ?? "", history: body?.history ?? [] });
    if (result.disabled || !result.stream) {
      return Response.json({ disabled: true, reason: result.reason ?? "disabled" }, { status: 200 });
    }
    if (result.blocked) {
      return Response.json({ disabled: false, blocked: true, reason: result.reason }, { status: 200 });
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of result.stream!) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text: chunk })}\n\n`));
          }
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        } catch {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: "llm_failed" })}\n\n`));
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  });
}
