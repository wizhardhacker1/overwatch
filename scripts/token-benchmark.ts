import { encode, encodeChat } from "gpt-tokenizer/encoding/o200k_base";
import { prepareChat, type ChatTurn } from "../lib/llm/chat";
import { asAdmin, setupTestEnv } from "../tests/helpers";
import { cacheClear } from "../lib/cache";

const MOCK_REPLY = "legacy-auth ci failed today on main.";

const QUESTIONS = [
  "Are we spending too much time on bugs?",
  "Is our release pipeline healthy?",
  "Are we on track to hit sprint goals?",
  "which builds failed today",
];

const TEN_TURN = [
  "Are we spending too much time on bugs?",
  "Is our release pipeline healthy?",
  "Are we on track to hit sprint goals?",
  "which builds failed today",
  "What open pull requests need review?",
  "Summarize the last answer in one sentence.",
  "Which repo has security alerts?",
  "What is our deployment frequency?",
  "which builds failed today",
  "Any incidents in the last day?",
];

type CallRecord = {
  url: string;
  promptTokens: number;
  completionTokens: number;
  maxTokens: number | null;
  messageCount: number;
};

function countMessages(messages: Array<{ role: string; content: string }>): number {
  return encodeChat(
    messages.map((message) => ({
      role: message.role as "system" | "user" | "assistant",
      content: message.content,
    })),
    "gpt-4o",
  ).length;
}

function sse(text: string, prompt: number, completion: number) {
  const body = [
    `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}`,
    `data: ${JSON.stringify({ usage: { prompt_tokens: prompt, completion_tokens: completion } })}`,
    "data: [DONE]",
    "",
  ].join("\n");
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

async function drain(stream: AsyncGenerator<string> | undefined): Promise<string> {
  let text = "";
  if (!stream) return text;
  for await (const chunk of stream) text += chunk;
  return text;
}

async function main() {
  await setupTestEnv();
  process.env.XAI_API_KEY = "xai-test";
  const calls: CallRecord[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (!url.includes("/chat/completions") && !url.includes("/v1/messages")) {
      throw new Error(`unexpected_fetch ${url}`);
    }
    const body = JSON.parse(String(init?.body ?? "{}")) as {
      messages?: Array<{ role: string; content: string }>;
      system?: string;
      max_tokens?: number;
    };
    const messages = [...(body.messages ?? [])];
    if (body.system) messages.unshift({ role: "system", content: body.system });
    const promptTokens = countMessages(messages);
    const completionTokens = encode(MOCK_REPLY).length;
    calls.push({
      url,
      promptTokens,
      completionTokens,
      maxTokens: body.max_tokens ?? null,
      messageCount: messages.length,
    });
    return sse(MOCK_REPLY, promptTokens, completionTokens);
  }) as typeof fetch;

  const singles = [];
  for (const question of QUESTIONS) {
    cacheClear();
    const before = calls.length;
    const result = await asAdmin(() => prepareChat({ question, fetchImpl }));
    const text = await drain(result.stream);
    const made = calls.slice(before);
    singles.push({
      question,
      llmCalls: made.length,
      cached: Boolean(result.cached),
      promptTokens: made.reduce((sum, call) => sum + call.promptTokens, 0),
      completionTokens: made.reduce((sum, call) => sum + call.completionTokens, 0),
      answerTokens: encode(text).length,
      maxTokens: made[0]?.maxTokens ?? null,
    });
  }

  cacheClear();
  const history: ChatTurn[] = [];
  const turns = [];
  for (const question of TEN_TURN) {
    const before = calls.length;
    const result = await asAdmin(() => prepareChat({ question, history, fetchImpl }));
    const text = await drain(result.stream);
    const made = calls.slice(before);
    history.push({ role: "user", content: question });
    history.push({ role: "assistant", content: text });
    turns.push({
      question,
      llmCalls: made.length,
      cached: Boolean(result.cached),
      promptTokens: made.reduce((sum, call) => sum + call.promptTokens, 0),
      completionTokens: made.reduce((sum, call) => sum + call.completionTokens, 0),
      answerTokens: encode(text).length,
    });
  }

  const cacheQuestion = "Give me a standup summary of delivery risk";
  cacheClear();
  const first = await asAdmin(() => prepareChat({ question: cacheQuestion, fetchImpl }));
  await drain(first.stream);
  const secondBefore = calls.length;
  const second = await asAdmin(() => prepareChat({ question: cacheQuestion, fetchImpl }));
  await drain(second.stream);
  const cacheProbe = {
    firstCached: Boolean(first.cached),
    secondCached: Boolean(second.cached),
    secondLlmCalls: calls.length - secondBefore,
  };

  const tenPrompt = turns.reduce((sum, turn) => sum + turn.promptTokens, 0);
  const tenCompletion = turns.reduce((sum, turn) => sum + turn.completionTokens, 0);
  console.log(
    JSON.stringify(
      {
        tokenizer: "o200k_base encodeChat(gpt-4o) for prompts, encode() for completions",
        mockReply: MOCK_REPLY,
        mockReplyTokens: encode(MOCK_REPLY).length,
        singles,
        tenTurn: {
          turns,
          llmCalls: turns.reduce((sum, turn) => sum + turn.llmCalls, 0),
          promptTokens: tenPrompt,
          completionTokens: tenCompletion,
          totalTokens: tenPrompt + tenCompletion,
        },
        cacheProbe,
        totalLlmCalls: calls.length,
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
