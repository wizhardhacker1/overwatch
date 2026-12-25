import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as dashboardGet } from "../app/api/dashboard/route";
import { GET as opsGet } from "../app/api/ops/route";
import { GET as pipelineGet } from "../app/api/pipeline/route";
import { GET as roadmapGet } from "../app/api/roadmap/route";
import { GET as utilizationGet } from "../app/api/utilization/route";
import { GET as chatGet, POST as chatPost } from "../app/api/chat/route";
import { GET as integrationsGet } from "../app/api/integrations/route";
import { GET as projectsGet } from "../app/api/projects/route";
import { POST as usersPost } from "../app/api/users/route";
import { prepareChat } from "../lib/llm/chat";
import { answerDirectly } from "../lib/llm/direct";
import { testLlmConnection } from "../lib/wizard";
import { sampleSnapshot } from "../lib/sample";
import { sampleOps } from "../lib/sample-ops";
import { addLlmUsage } from "../lib/store";
import { createUser } from "../lib/users";
import { asAdmin, sessionCookie, setupTestEnv } from "./helpers";
import { cacheClear } from "../lib/cache";

function sseResponse(text: string, prompt = 42, completion = 11) {
  const body = [
    `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}`,
    `data: ${JSON.stringify({ usage: { prompt_tokens: prompt, completion_tokens: completion } })}`,
    "data: [DONE]",
    "",
  ].join("\n");
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

function llmUrls(spy: ReturnType<typeof vi.spyOn>) {
  return spy.mock.calls
    .map((call: unknown[]) => String(call[0]))
    .filter((url: string) => /chat\/completions|\/v1\/messages|\/v1\/models/.test(url));
}

describe("token efficiency audit", () => {
  beforeEach(async () => {
    await setupTestEnv();
    process.env.XAI_API_KEY = "xai-test";
  });

  it("makes zero LLM calls on page loads, polling, metrics, and utilization", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    const cookie = await sessionCookie();
    const headers = { cookie };
    const routes = [dashboardGet, opsGet, pipelineGet, roadmapGet, utilizationGet, chatGet, integrationsGet, projectsGet];
    for (const route of routes) {
      const response = await route(new Request("http://localhost/api/x", { headers }));
      expect(response.status).toBe(200);
    }
    expect(llmUrls(spy)).toEqual([]);
    spy.mockRestore();
  });

  it("uses the models list for LLM test connection and never a completion", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe("https://api.grok.com/v1/models");
      expect(init?.method ?? "GET").toBe("GET");
      expect(init?.body).toBeUndefined();
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    });
    const result = await asAdmin(() => testLlmConnection("xai", "xai-test", fetchImpl as unknown as typeof fetch));
    expect(result.ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("answers the three key questions and failed builds with no LLM call", async () => {
    const fetchImpl = vi.fn(async () => sseResponse("nope"));
    const questions = [
      "Are we spending too much time on bugs?",
      "Is our release pipeline healthy?",
      "Are we on track to hit sprint goals?",
      "which builds failed today",
    ];
    for (const question of questions) {
      expect(answerDirectly(question, sampleSnapshot(), sampleOps())).toBeTruthy();
      const result = await asAdmin(() => prepareChat({ question, fetchImpl: fetchImpl as unknown as typeof fetch }));
      expect(result.direct).toBe(true);
      let text = "";
      for await (const chunk of result.stream!) text += chunk;
      expect(text.length).toBeGreaterThan(8);
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("caches a model answer for the same question and data version", async () => {
    const fetchImpl = vi.fn(async () => sseResponse("standup summary", 90, 12));
    const first = await asAdmin(() =>
      prepareChat({ question: "Give me a standup summary of delivery risk", fetchImpl: fetchImpl as unknown as typeof fetch }),
    );
    for await (const _chunk of first.stream!) {
      /* drain */
    }
    const second = await asAdmin(() =>
      prepareChat({ question: "Give me a standup summary of delivery risk", fetchImpl: fetchImpl as unknown as typeof fetch }),
    );
    expect(second.cached).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("hard-stops model calls when the daily token budget is used", async () => {
    asAdmin(() => addLlmUsage("xai", "grok-4.7", 80, 20, false));
    const cookie = await sessionCookie();
    const budget = await usersPost(
      new Request("http://localhost/api/users", {
        method: "POST",
        headers: { "content-type": "application/json", cookie, "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ action: "budget", id: (await import("../lib/users")).getUserByUsername("admin")!.id, dailyTokenBudget: 50 }),
      }),
    );
    expect(budget.status).toBe(200);
    const fetchImpl = vi.fn(async () => sseResponse("should not run"));
    const blocked = await asAdmin(() =>
      prepareChat({ question: "Give me a standup summary of delivery risk", fetchImpl: fetchImpl as unknown as typeof fetch }),
    );
    expect(blocked.blocked).toBe(true);
    expect(blocked.reason).toMatch(/Daily token budget reached/);
    expect(fetchImpl).not.toHaveBeenCalled();

    const direct = await asAdmin(() =>
      prepareChat({ question: "which builds failed today", fetchImpl: fetchImpl as unknown as typeof fetch }),
    );
    expect(direct.direct).toBe(true);
  });

  it("does not let a non-admin set another user's budget", async () => {
    const other = await createUser({ username: "pilot", password: "correct-horse-battery", role: "user" });
    const cookie = await sessionCookie("pilot");
    const response = await usersPost(
      new Request("http://localhost/api/users", {
        method: "POST",
        headers: { "content-type": "application/json", cookie, "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ action: "budget", id: other.id, dailyTokenBudget: 10 }),
      }),
    );
    expect(response.status).toBe(403);
  });

  it("shows per-user usage and estimated cost to an admin", async () => {
    asAdmin(() => addLlmUsage("xai", "grok-4.7", 1000, 500, false));
    const cookie = await sessionCookie();
    const response = await utilizationGet(new Request("http://localhost/api/utilization", { headers: { cookie } }));
    const json = await response.json();
    expect(json.usage.totals.totalTokens).toBe(1500);
    expect(json.usage.estimatedCostUsd).toBeGreaterThan(0);
    expect(json.usage.perUser?.[0]?.username).toBe("admin");
    cacheClear();
  });

  it("chat POST still requires a user message and does not run on GET", async () => {
    const cookie = await sessionCookie();
    const status = await chatGet(new Request("http://localhost/api/chat", { headers: { cookie } }));
    expect(await status.json()).toEqual({ enabled: true });
    const spy = vi.spyOn(globalThis, "fetch");
    await chatPost(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json", cookie, "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ question: "which builds failed today" }),
      }),
    );
    expect(llmUrls(spy)).toEqual([]);
    spy.mockRestore();
  });
});
