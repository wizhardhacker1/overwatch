import { beforeEach, describe, expect, it } from "vitest";
import { encode, encodeChat } from "gpt-tokenizer/encoding/o200k_base";
import { prepareChat, type ChatTurn } from "../lib/llm/chat";
import { cacheClear } from "../lib/cache";
import { asAdmin, setupTestEnv } from "./helpers";

const MOCK_REPLY = "legacy-auth ci failed today on main.";
const CORE = [
  "Are we spending too much time on bugs?",
  "Is our release pipeline healthy?",
  "Are we on track to hit sprint goals?",
  "which builds failed today",
];
const TEN_TURN = [
  ...CORE,
  "What open pull requests need review?",
  "Summarize the last answer in one sentence.",
  "Which repo has security alerts?",
  "What is our deployment frequency?",
  "which builds failed today",
  "Any incidents in the last day?",
];

function countMessages(messages: Array<{ role: string; content: string }>): number {
  return encodeChat(
    messages.map((message) => ({
      role: message.role as "system" | "user" | "assistant",
      content: message.content,
    })),
    "gpt-4o",
  ).length;
}

describe("token budget", () => {
  beforeEach(async () => {
    await setupTestEnv();
    process.env.XAI_API_KEY = "xai-test";
  });

  it("keeps core questions at 0 tokens and the 10-turn chat at or under 1250", async () => {
    let total = 0;
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      expect(url).toContain("/chat/completions");
      const body = JSON.parse(String(init?.body ?? "{}")) as { messages?: Array<{ role: string; content: string }> };
      const promptTokens = countMessages(body.messages ?? []);
      const completionTokens = encode(MOCK_REPLY).length;
      total += promptTokens + completionTokens;
      const payload = [
        `data: ${JSON.stringify({ choices: [{ delta: { content: MOCK_REPLY } }] })}`,
        `data: ${JSON.stringify({ usage: { prompt_tokens: promptTokens, completion_tokens: completionTokens } })}`,
        "data: [DONE]",
        "",
      ].join("\n");
      return new Response(payload, { status: 200, headers: { "content-type": "text/event-stream" } });
    }) as typeof fetch;

    for (const question of CORE) {
      cacheClear();
      const before = total;
      const result = await asAdmin(() => prepareChat({ question, fetchImpl }));
      for await (const _chunk of result.stream!) {
        /* drain */
      }
      expect(result.direct).toBe(true);
      expect(total - before).toBe(0);
    }

    cacheClear();
    total = 0;
    const history: ChatTurn[] = [];
    for (const question of TEN_TURN) {
      const result = await asAdmin(() => prepareChat({ question, history, fetchImpl }));
      let text = "";
      for await (const chunk of result.stream!) text += chunk;
      history.push({ role: "user", content: question });
      history.push({ role: "assistant", content: text });
    }
    expect(total).toBeLessThanOrEqual(1250);
    expect(total).toBeGreaterThan(0);
  });
});
