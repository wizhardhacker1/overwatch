import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as chatGet } from "../app/api/chat/route";
import { POST as settingsPost, GET as settingsGet } from "../app/api/settings/route";
import { prepareChat } from "../lib/llm/chat";
import { chatEnabled, getLlmSettings, setLlmSettings } from "../lib/llm/settings";
import { buildCompactContext } from "../lib/llm/context";
import { sampleSnapshot } from "../lib/sample";
import { asAdmin, sessionCookie, setupTestEnv } from "./helpers";

function sseResponse(text: string, prompt = 42, completion = 11) {
  const body = [
    `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}`,
    `data: ${JSON.stringify({ usage: { prompt_tokens: prompt, completion_tokens: completion } })}`,
    "data: [DONE]",
    "",
  ].join("\n");
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

describe("chat and LLM settings", () => {
  beforeEach(async () => {
    await setupTestEnv();
  });

  it("disables chat when the provider key is missing", async () => {
    expect(asAdmin(() => chatEnabled())).toBe(false);
    const cookie = await sessionCookie();
    const status = await chatGet(new Request("http://localhost/api/chat", { headers: { cookie } }));
    expect(await status.json()).toEqual({ enabled: false });
    const result = await asAdmin(() => prepareChat({ question: "which builds failed today" }));
    expect(result.disabled).toBe(true);
  });

  it("selects xAI by default and can switch to a configured provider", () => {
    asAdmin(() => {
      expect(getLlmSettings().provider).toBe("xai");
      process.env.OPENAI_API_KEY = "sk-test";
      const next = setLlmSettings({ provider: "openai", model: "gpt-4.1-mini" });
      expect(next.provider).toBe("openai");
      expect(chatEnabled()).toBe(true);
    });
  });

  it("builds compact context without raw diffs", () => {
    const context = buildCompactContext(sampleSnapshot(), "which builds failed today");
    expect(context).toContain("failed_builds=");
    expect(context).not.toContain("diff --git");
  });

  it("calls the mocked xAI API only for a chat question and records tokens", async () => {
    process.env.XAI_API_KEY = "xai-test";
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => sseResponse("legacy-auth failed", 128, 24));
    const result = await asAdmin(() =>
      prepareChat({ question: "which builds failed today", fetchImpl: fetchImpl as unknown as typeof fetch }),
    );
    expect(result.disabled).toBe(false);
    let text = "";
    for await (const chunk of result.stream!) text += chunk;
    expect(text).toContain("legacy-auth failed");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(String(fetchImpl.mock.calls[0]?.[0])).toBe("https://api.x.ai/v1/chat/completions");
  });

  it("requires auth and CSRF on settings mutations", async () => {
    const unauth = await settingsPost(
      new Request("http://localhost/api/settings", {
        method: "POST",
        headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ model: "grok-4.7" }),
      }),
    );
    expect(unauth.status).toBe(401);

    const cookie = await sessionCookie();
    const csrf = await settingsPost(
      new Request("http://localhost/api/settings", {
        method: "POST",
        headers: { "content-type": "application/json", cookie, "sec-fetch-site": "cross-site" },
        body: JSON.stringify({ model: "grok-4.7" }),
      }),
    );
    expect(csrf.status).toBe(403);

    const ok = await settingsGet(new Request("http://localhost/api/settings", { headers: { cookie } }));
    expect(ok.status).toBe(200);
  });
});
