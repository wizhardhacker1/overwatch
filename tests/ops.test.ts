import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as opsGet } from "../app/api/ops/route";
import { POST as integrationsPost, GET as integrationsGet } from "../app/api/integrations/route";
import { POST as probesPost } from "../app/api/health/probes/route";
import { POST as coveragePost } from "../app/api/coverage/route";
import { doraFromInputs, prSizeBucket, reviewCoverage, sprintProgress } from "../lib/metrics";
import { assertBitbucketBaseUrl, assertJiraBaseUrl, isPrivateIp } from "../lib/ssrf";
import { createUser } from "../lib/users";
import { sessionCookie, setupTestEnv } from "./helpers";

describe("metrics formulas", () => {
  it("computes DORA and cycle time from inputs", () => {
    const dora = doraFromInputs({
      deployments: 8,
      days: 14,
      leadTimes: [6, 12, 18],
      failedDeploys: 1,
      totalDeploys: 8,
      restoreHours: [2, 4],
      pulls: [{ createdAt: "2026-12-20T10:00:00Z", firstCommitAt: "2026-12-20T08:00:00Z", firstReviewAt: "2026-12-20T14:00:00Z", mergedAt: "2026-12-21T10:00:00Z" }],
    });
    expect(dora.deploymentFrequency).toBe(0.6);
    expect(dora.leadTimeHours).toBe(12);
    expect(dora.changeFailureRate).toBe(13);
    expect(dora.mttrHours).toBe(4);
    expect(dora.cycle.pickupHours).toBe(4);
  });

  it("buckets PR size, review coverage, and sprint progress", () => {
    expect(prSizeBucket(40, 8)).toBe("s");
    expect(reviewCoverage([{ reviewers: 1 }, { reviewers: 0 }])).toBe(50);
    expect(sprintProgress(8, 6)).toBe(75);
  });
});

describe("provider URL guards", () => {
  it("allows Atlassian and Bitbucket hosts and blocks others", () => {
    expect(assertJiraBaseUrl("https://acme.atlassian.net")).toBe("https://acme.atlassian.net");
    expect(() => assertJiraBaseUrl("https://evil.example")).toThrow();
    expect(() => assertJiraBaseUrl("http://acme.atlassian.net")).toThrow();
    expect(assertBitbucketBaseUrl()).toBe("https://api.bitbucket.org");
    expect(isPrivateIp("127.0.0.1")).toBe(true);
    expect(isPrivateIp("169.254.169.254")).toBe(true);
    expect(isPrivateIp("8.8.8.8")).toBe(false);
  });
});

describe("ops APIs authz", () => {
  beforeEach(async () => {
    await setupTestEnv();
  });

  it("returns sample ops for a signed-in user", async () => {
    const cookie = await sessionCookie();
    const response = await opsGet(new Request("http://localhost/api/ops", { headers: { cookie } }));
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.dora.deploymentFrequency).toBeGreaterThan(0);
    expect(json.alerts.length).toBeGreaterThan(0);
  });

  it("rejects unauthenticated ops and integration mutations", async () => {
    expect((await opsGet(new Request("http://localhost/api/ops"))).status).toBe(401);
    const csrf = await integrationsPost(
      new Request("http://localhost/api/integrations", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: await sessionCookie(), "sec-fetch-site": "cross-site" },
        body: JSON.stringify({ action: "bitbucket", user: "a", token: "b" }),
      }),
    );
    expect(csrf.status).toBe(403);
  });

  it("stores Bitbucket credentials without returning the secret", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ username: "ada" }), { status: 200 }));
    const cookie = await sessionCookie();
    const saved = await integrationsPost(
      new Request("http://localhost/api/integrations", {
        method: "POST",
        headers: { "content-type": "application/json", cookie, "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ action: "bitbucket", user: "ada", token: "bb_secret_token_zzzz" }),
      }),
    );
    expect(saved.status).toBe(200);
    const listed = await integrationsGet(new Request("http://localhost/api/integrations", { headers: { cookie } }));
    const json = await listed.json();
    expect(JSON.stringify(json)).not.toContain("bb_secret_token_zzzz");
    expect(json.bitbucketLast4).toBe("zzzz");
    vi.restoreAllMocks();
  });

  it("isolates provider secrets between users", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ username: "ada" }), { status: 200 }));
    await integrationsPost(
      new Request("http://localhost/api/integrations", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: await sessionCookie(), "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ action: "bitbucket", user: "ada", token: "bb_secret_token_zzzz" }),
      }),
    );
    await createUser({ username: "alice", password: "alice-password-1", role: "user" });
    const alice = await integrationsGet(new Request("http://localhost/api/integrations", { headers: { cookie: await sessionCookie("alice") } }));
    const json = await alice.json();
    expect(json.hasBitbucket).toBe(false);
    vi.restoreAllMocks();
  });

  it("blocks private probe URLs and accepts coverage uploads with CSRF", async () => {
    const cookie = await sessionCookie();
    const blocked = await probesPost(
      new Request("http://localhost/api/health/probes", {
        method: "POST",
        headers: { "content-type": "application/json", cookie, "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ name: "meta", url: "https://127.0.0.1/health" }),
      }),
    );
    expect(blocked.status).toBe(400);

    const coverage = await coveragePost(
      new Request("http://localhost/api/coverage", {
        method: "POST",
        headers: { "content-type": "application/json", cookie, "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ repo: "overwatch", coverage: 81.5 }),
      }),
    );
    expect(coverage.status).toBe(200);
  });
});
