import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as analyzePost } from "../app/api/projects/[id]/readme-analysis/route";
import { parseReadmeAnalysis } from "../lib/readme-analysis";
import { discoverProjects, listVisibleProjects } from "../lib/projects";
import { saveGithubToken } from "../lib/secrets";
import { asAdmin, sessionCookie, setupTestEnv } from "./helpers";

const ANALYSIS = {
  appType: "ops dashboard",
  industry: "software delivery",
  features: [{ title: "Live metrics", summary: "Shows delivery health." }],
  suggestions: [{ title: "Release checklist", rationale: "Delivery teams need a go/no-go gate.", priority: "high" }],
};

function sse(text: string, finish = "stop") {
  const body = [
    `data: ${JSON.stringify({ choices: [{ delta: { content: text }, finish_reason: finish }] })}`,
    `data: ${JSON.stringify({ usage: { prompt_tokens: 20, completion_tokens: 12 } })}`,
    "data: [DONE]",
    "",
  ].join("\n");
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

function truncatedPayload() {
  const features = Array.from({ length: 6 }, (_, index) => ({
    title: `Feature ${index + 1}`,
    summary: `Summary ${index + 1} ${"detail ".repeat(28)}`.trim(),
  }));
  const full = JSON.stringify({
    appType: "ops dashboard",
    industry: "software delivery",
    features,
    suggestions: [{ title: "Release checklist", rationale: "Delivery teams need a go/no-go gate.", priority: "high" }],
  });
  const cut = full.slice(0, 1680);
  expect(cut.length).toBeGreaterThan(1600);
  expect(cut.length).toBeLessThan(1800);
  return cut;
}

function mockProjectApis(llm: (body: string) => Response) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.includes("/user/repos")) {
      return Response.json([{ name: "GROK-UI", full_name: "wizhardhacker1/GROK-UI", private: true, html_url: "https://github.com/wizhardhacker1/GROK-UI", default_branch: "main" }]);
    }
    if (url.includes("/commits/")) return Response.json({ sha: "commitsha1" });
    if (url.includes("/languages")) return Response.json({ TypeScript: 10 });
    if (url.includes("/git/trees/")) return Response.json({ tree: [{ path: "README.md", type: "blob" }] });
    if (url.includes("/contents/.github/workflows") && !url.includes(".yml")) return Response.json([]);
    if (url.includes("/contents/")) {
      return Response.json({ encoding: "base64", content: Buffer.from("# Overwatch\nShows delivery health.").toString("base64") });
    }
    if (url.includes("/repos/") && !url.includes("/pulls") && !url.includes("/actions") && !url.includes("/dependabot") && !url.includes("/code-scanning") && !url.includes("/releases") && !url.includes("/tags")) {
      return Response.json({ default_branch: "main", description: "UI", language: "TypeScript" });
    }
    if (url.includes("/chat/completions")) return llm(String(init?.body ?? ""));
    return Response.json([]);
  });
}

async function analyze(llmText: string, finish = "stop") {
  const spy = mockProjectApis(() => sse(llmText, finish));
  await asAdmin(() => discoverProjects());
  const id = asAdmin(() => listVisibleProjects()[0].id);
  const cookie = await sessionCookie();
  const response = await analyzePost(
    new Request(`http://localhost/api/projects/${id}/readme-analysis`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie, "sec-fetch-site": "same-origin" },
      body: JSON.stringify({ force: true }),
    }),
    { params: Promise.resolve({ id }) },
  );
  const json = await response.json();
  spy.mockRestore();
  return { response, json, id };
}

describe("analysis JSON parsing", () => {
  beforeEach(async () => {
    await setupTestEnv();
    process.env.XAI_API_KEY = "xai-test";
    asAdmin(() => saveGithubToken("ghp_readme_token", "wizhardhacker1"));
  });

  it("parses markdown-fenced JSON and trailing commas", () => {
    const fenced = "```json\n" + JSON.stringify(ANALYSIS) + "\n```";
    expect(parseReadmeAnalysis(fenced).features[0]?.title).toBe("Live metrics");
    const trailing = '{"appType":"ops dashboard","industry":"software delivery","features":[{"title":"Live metrics","summary":"Shows delivery health.",},],"suggestions":[],}';
    expect(parseReadmeAnalysis(trailing).industry).toBe("software delivery");
  });

  it("recovers completed items from JSON truncated around 1600-1800 characters", () => {
    const recovered = parseReadmeAnalysis(truncatedPayload(), { truncated: true });
    expect(recovered.appType).toBe("ops dashboard");
    expect(recovered.features.length).toBeGreaterThan(0);
    expect(recovered.features.every((item) => item.title && item.summary)).toBe(true);
  });

  it("returns a clean error for truncated analysis that cannot be recovered", async () => {
    const { response, json } = await analyze('{"appType":"ops dashboard","industry":"software delivery","features":[{"title":"Live', "length");
    expect(response.status).toBe(400);
    expect(json.error).toBe("The analysis was cut off before it finished. Try again.");
    expect(String(json.error)).not.toMatch(/JSON|position|Unexpected/);
  });

  it("returns a clean error for unrecoverable malformed JSON", async () => {
    const { response, json } = await analyze("this is not json at all");
    expect(response.status).toBe(400);
    expect(json.error).toBe("The analysis response was not valid JSON. Try again.");
    expect(String(json.error)).not.toMatch(/Unexpected|position/);
  });

  it("requests JSON mode and retries once without it after a 400", async () => {
    const bodies: string[] = [];
    const spy = mockProjectApis((body) => {
      bodies.push(body);
      if (bodies.length === 1) return new Response("response_format rejected", { status: 400 });
      return sse(JSON.stringify(ANALYSIS));
    });
    await asAdmin(() => discoverProjects());
    const id = asAdmin(() => listVisibleProjects()[0].id);
    const cookie = await sessionCookie();
    const response = await analyzePost(
      new Request(`http://localhost/api/projects/${id}/readme-analysis`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie, "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ force: true }),
      }),
      { params: Promise.resolve({ id }) },
    );
    expect(response.status).toBe(200);
    expect(bodies[0]).toContain("json_object");
    expect(bodies[0]).toContain('"max_tokens":1500');
    expect(bodies[1]).not.toContain("response_format");
    spy.mockRestore();
  });
});
