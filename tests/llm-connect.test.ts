import { describe, expect, it } from "vitest";
import { mapProviderFailure, mapProviderStatus } from "../lib/llm/connect";
import { testLlmConnection } from "../lib/wizard";
import { asAdmin, setupTestEnv } from "./helpers";

describe("provider error mapping", () => {
  it("maps DNS, TLS, and timeout failures", () => {
    expect(mapProviderFailure(Object.assign(new Error("getaddrinfo ENOTFOUND api.grok.com"), { cause: { code: "ENOTFOUND" } })).code).toBe("dns");
    expect(mapProviderFailure(Object.assign(new Error("certificate verify failed"), { cause: { code: "UNABLE_TO_VERIFY_LEAF_SIGNATURE" } })).code).toBe("tls");
    expect(mapProviderFailure(Object.assign(new Error("aborted"), { cause: { code: "UND_ERR_CONNECT_TIMEOUT" } })).code).toBe("timeout");
  });

  it("maps HTTP status codes and redacts the key", () => {
    const key = "xai-secret-key-value";
    expect(mapProviderStatus(401, `bad ${key}`, key).error).not.toContain(key);
    expect(mapProviderStatus(401, "nope", key).code).toBe("unauthorized");
    expect(mapProviderStatus(400, "Incorrect API key provided.", key).code).toBe("unauthorized");
    expect(mapProviderStatus(403, "no credits", key).code).toBe("forbidden");
    expect(mapProviderStatus(404, "missing model", key).code).toBe("not_found");
    expect(mapProviderStatus(429, "slow down", key).code).toBe("rate_limited");
  });

  it("saves the key before testing and returns model ids", async () => {
    await setupTestEnv();
    const fetchImpl = (async (input: RequestInfo | URL) => {
      expect(String(input)).toContain("/v1/models");
      return new Response(JSON.stringify({ data: [{ id: "grok-4.7" }] }), { status: 200 });
    }) as typeof fetch;
    const result = await asAdmin(() => testLlmConnection("xai", "xai-test-key", fetchImpl));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.models).toContain("grok-4.7");
  });
});
