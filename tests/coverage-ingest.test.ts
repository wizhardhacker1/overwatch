import { beforeEach, describe, expect, it } from "vitest";
import { POST as ingestPost } from "../app/api/coverage/ingest/route";
import { GET as opsGet } from "../app/api/ops/route";
import { addBot, approveBot, revokeBotSecret } from "../lib/bots-admin";
import { signPayload } from "../lib/webhook";
import { asAdmin, sessionCookie, setupTestEnv } from "./helpers";
import { createBotWithSecret } from "../lib/registry";

function signedRequest(secret: string, body: object, botId: string, ts = Date.now()) {
  const raw = JSON.stringify(body);
  const timestamp = String(ts);
  return new Request("http://localhost/api/coverage/ingest", {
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

describe("coverage ingest", () => {
  beforeEach(async () => {
    await setupTestEnv();
  });

  it("rejects a bad signature", async () => {
    const created = asAdmin(() => addBot({ name: "Cov" }));
    const response = await ingestPost(
      signedRequest("wrong-secret", { id: "c1", repo: "wizhardhacker1/overwatch", coverage: 80 }, created.bot.id),
    );
    expect(response.status).toBe(401);
  });

  it("rejects stale timestamps and replayed uploads", async () => {
    const created = asAdmin(() => addBot({ name: "Cov" }));
    const stale = await ingestPost(
      signedRequest(created.secret, { id: "stale", repo: "wizhardhacker1/overwatch", coverage: 80 }, created.bot.id, Date.now() - 10 * 60_000),
    );
    expect(stale.status).toBe(401);
    const body = { id: "once", repo: "wizhardhacker1/overwatch", coverage: 81.5 };
    expect((await ingestPost(signedRequest(created.secret, body, created.bot.id))).status).toBe(200);
    expect((await ingestPost(signedRequest(created.secret, body, created.bot.id))).status).toBe(409);
  });

  it("rejects a revoked bot and a pending bot", async () => {
    const created = asAdmin(() => addBot({ name: "Revoke" }));
    asAdmin(() => revokeBotSecret(created.bot.id));
    expect(
      (await ingestPost(signedRequest(created.secret, { id: "rev", repo: "wizhardhacker1/overwatch", coverage: 70 }, created.bot.id))).status,
    ).toBe(401);

    const pending = asAdmin(() => createBotWithSecret({ name: "Pending", status: "pending" }));
    expect(
      (await ingestPost(signedRequest(pending.secret, { id: "pend", repo: "wizhardhacker1/overwatch", coverage: 70 }, pending.bot.id))).status,
    ).toBe(403);
    asAdmin(() => approveBot(pending.bot.id));
  });

  it("rejects out-of-range coverage and invalid repos", async () => {
    const created = asAdmin(() => addBot({ name: "Range" }));
    expect(
      (await ingestPost(signedRequest(created.secret, { id: "bad-range", repo: "wizhardhacker1/overwatch", coverage: 140 }, created.bot.id))).status,
    ).toBe(400);
    expect(
      (await ingestPost(signedRequest(created.secret, { id: "bad-repo", repo: "not-a-repo", coverage: 50 }, created.bot.id))).status,
    ).toBe(400);
  });

  it("records coverage so the quality card leaves not_configured", async () => {
    const created = asAdmin(() => addBot({ name: "Upload" }));
    const uploaded = await ingestPost(
      signedRequest(created.secret, { id: "ok", repo: "wizhardhacker1/overwatch", coverage: 88.2 }, created.bot.id),
    );
    expect(uploaded.status).toBe(200);
    const ops = await opsGet(new Request("http://localhost/api/ops", { headers: { cookie: await sessionCookie() } }));
    const json = await ops.json();
    expect(json.quality.coverage).toBe(88.2);
    expect(json.quality.coverageStatus).toBe("uploaded");
  });
});
