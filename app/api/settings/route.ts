import { withSessionUser } from "@/lib/auth";
import { getBranding, setBranding } from "@/lib/branding";
import { guardMutation, guardRead } from "@/lib/guard";
import { chatEnabled, getLlmSettings, setLlmSettings } from "@/lib/llm/settings";
import { requireMfaForAll, setRequireMfaForAll } from "@/lib/mfa";
import { listProviderStatus } from "@/lib/llm/providers";
import { llmUsageTotals } from "@/lib/store";

export async function GET(request: Request) {
  const gate = await guardRead(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, () =>
    Response.json(
      {
        branding: getBranding(),
        llm: getLlmSettings(),
        providers: listProviderStatus(),
        chatEnabled: chatEnabled(),
        usage: llmUsageTotals(),
        requireMfa: requireMfaForAll(),
        role: gate.role,
      },
      { headers: { "cache-control": "no-store" } },
    ),
  );
}

export async function POST(request: Request) {
  const gate = await guardMutation(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, async () => {
    const body = (await request.json().catch(() => null)) as {
      provider?: string;
      model?: string;
      appName?: string;
      assistantName?: string;
      requireMfa?: boolean;
    } | null;
    try {
      if (body?.appName !== undefined || body?.assistantName !== undefined) {
        if (gate.role !== "admin") return Response.json({ error: "forbidden" }, { status: 403 });
        setBranding({ appName: body.appName, assistantName: body.assistantName });
      }
      if (body?.provider || body?.model) {
        setLlmSettings({ provider: body.provider, model: body.model });
      }
      if (body?.requireMfa !== undefined) {
        if (gate.role !== "admin") return Response.json({ error: "forbidden" }, { status: 403 });
        setRequireMfaForAll(Boolean(body.requireMfa));
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "invalid_settings";
      return Response.json({ error: message }, { status: 400 });
    }
    return Response.json({
      branding: getBranding(),
      llm: getLlmSettings(),
      providers: listProviderStatus(),
      chatEnabled: chatEnabled(),
      usage: llmUsageTotals(),
      requireMfa: requireMfaForAll(),
      role: gate.role,
    });
  });
}
