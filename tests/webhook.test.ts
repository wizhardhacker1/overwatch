import { beforeEach, describe, expect, it } from "vitest";
import { handleWebhook, signPayload } from "../lib/webhook";
import { addBot, revokeBotSecret } from "../lib/bots-admin";
import { findBotById } from "../lib/registry";
import { asAdmin, setupTestEnv } from "./helpers";

function signedRequest(secret: string, body: object, botId: string, ts = Date.now()) {
  const raw = JSON.stringify(body);
  const timestamp = String(ts);
  return new Request("http://localhost/api/webhooks/agent", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-ow-timestamp": timestamp,
      "x-ow-signature": signPayload(secret, timestamp, raw),
      "x-ow-bot-id": botId,
      "x-ow-user": "admin",
    },
    body: raw,
  });
}

describe("webhook signatures and bot enrollment", () => {
  beforeEach(async () => {
    await setupTestEnv();
  });

  it("rejects a bad signature", async () => {
    const created = asAdmin(() => addBot({ name: "Probe" }));
    const response = await handleWebhook(signedRequest("wrong-secret", { id: "e1", title: "hi" }, created.bot.id));
    expect(response.status).toBe(401);
  });

  it("accepts a valid per-bot signature", async () => {
    const created = asAdmin(() => addBot({ name: "Probe" }));
    const response = await handleWebhook(
      signedRequest(created.secret, { id: "e2", title: "task start", status: "online", task: "scan" }, created.bot.id),
    );
    expect(response.status).toBe(200);
  });

  it("rejects replayed events", async () => {
    const created = asAdmin(() => addBot({ name: "Probe" }));
    const body = { id: "same-event", title: "once" };
    expect((await handleWebhook(signedRequest(created.secret, body, created.bot.id))).status).toBe(200);
    expect((await handleWebhook(signedRequest(created.secret, body, created.bot.id))).status).toBe(409);
  });

  it("auto-enrolls an unknown bot as pending", async () => {
    const response = await handleWebhook(
      signedRequest("enroll-secret", { id: "enroll-1", botId: "newbot", name: "New Bot", title: "hello" }, "newbot"),
    );
    expect(response.status).toBe(200);
    expect(asAdmin(() => findBotById("newbot")?.status)).toBe("pending");
  });

  it("rejects a revoked secret", async () => {
    const created = asAdmin(() => addBot({ name: "Revoke Me" }));
    asAdmin(() => revokeBotSecret(created.bot.id));
    const response = await handleWebhook(signedRequest(created.secret, { id: "rev-1", title: "nope" }, created.bot.id));
    expect(response.status).toBe(401);
  });
});
