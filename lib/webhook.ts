import { createHmac, timingSafeEqual } from "node:crypto";
import { decryptSecret } from "./crypto-secret";
import { enrollmentSecret, webhookSecret } from "./env";
import { createBotWithSecret, findBotById, seedBotsIfEmpty } from "./registry";
import { runWithUser } from "./request-context";
import { sanitizeText } from "./safe";
import { getUserByUsername } from "./users";
import {
  addBotUsage,
  countRecentBotEvents,
  getBotRow,
  insertEvent,
  rememberReplay,
  upsertBotStatus,
} from "./store";

const MAX_SKEW_MS = 5 * 60_000;
const PENDING_RATE_LIMIT = 10;

export type WebhookBody = {
  id?: string;
  botId?: string;
  type?: string;
  title?: string;
  detail?: string;
  repo?: string;
  coverage?: number;
  status?: string;
  task?: string;
  usage?: { tokens?: number; requests?: number; costUsd?: number };
  name?: string;
};

export type SignedBotContext = {
  user: { id: string; username: string; role: "admin" | "user" };
  botId: string;
  body: WebhookBody;
  rawBody: string;
  replayId: string;
  pending: boolean;
  enrolled: boolean;
};

export function signPayload(secret: string, timestamp: string, rawBody: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
}

export function verifySignature(secret: string, timestamp: string, rawBody: string, signature: string): boolean {
  const expected = signPayload(secret, timestamp, rawBody);
  const left = Buffer.from(expected, "hex");
  const right = Buffer.from(signature.replace(/^sha256=/, ""), "hex");
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function header(request: Request, name: string): string {
  return request.headers.get(name) ?? "";
}

export async function authenticateSignedBot(
  request: Request,
  options: { approvedOnly?: boolean } = {},
): Promise<SignedBotContext | Response> {
  const username = (request.headers.get("x-ow-user") ?? "").toLowerCase();
  const user = username ? getUserByUsername(username) : undefined;
  if (!user || user.disabled) {
    return Response.json({ error: "unknown_user" }, { status: 401 });
  }
  return runWithUser({ id: user.id, username: user.username, role: user.role }, () =>
    authenticateSignedBotForUser(request, { id: user.id, username: user.username, role: user.role }, options),
  );
}

async function authenticateSignedBotForUser(
  request: Request,
  user: { id: string; username: string; role: "admin" | "user" },
  options: { approvedOnly?: boolean },
): Promise<SignedBotContext | Response> {
  seedBotsIfEmpty();
  const rawBody = await request.text();
  if (rawBody.length > 32_000) {
    return Response.json({ error: "payload_too_large" }, { status: 413 });
  }

  const timestamp = header(request, "x-ow-timestamp");
  const signature = header(request, "x-ow-signature");
  const botHeader = header(request, "x-ow-bot-id");
  if (!timestamp || !signature) {
    return Response.json({ error: "missing_signature" }, { status: 401 });
  }
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > MAX_SKEW_MS) {
    return Response.json({ error: "stale_timestamp" }, { status: 401 });
  }

  let body: WebhookBody;
  try {
    body = JSON.parse(rawBody) as WebhookBody;
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }

  const botId = sanitizeText(botHeader || body.botId, 40).toLowerCase();
  if (!botId) return Response.json({ error: "missing_bot_id" }, { status: 400 });

  const replayId = sanitizeText(body.id, 80) || `${botId}:${timestamp}:${signature.slice(0, 16)}`;
  if (!rememberReplay(replayId)) {
    return Response.json({ error: "replay" }, { status: 409 });
  }

  const existing = getBotRow(botId);
  const enroll = enrollmentSecret();
  const shared = webhookSecret();

  let secret: string | null = null;
  let enrolled = false;

  if (existing) {
    if (existing.secret_revoked) {
      return Response.json({ error: "secret_revoked" }, { status: 401 });
    }
    if (existing.secret_enc) secret = decryptSecret(existing.secret_enc);
    if (!secret) secret = shared ?? null;
  } else if (!options.approvedOnly && enroll && verifySignature(enroll, timestamp, rawBody, signature)) {
    createBotWithSecret({
      id: botId,
      name: sanitizeText(body.name, 60) || botId,
      status: "pending",
    });
    secret = enroll;
    enrolled = true;
  } else {
    return Response.json({ error: "unknown_bot" }, { status: 401 });
  }

  if (!secret || !verifySignature(secret, timestamp, rawBody, signature)) {
    return Response.json({ error: "invalid_signature" }, { status: 401 });
  }

  const bot = findBotById(botId);
  const pending = bot?.status === "pending";
  if (options.approvedOnly && (pending || bot?.status !== "approved")) {
    return Response.json({ error: "bot_not_approved" }, { status: 403 });
  }
  return { user, botId, body, rawBody, replayId, pending, enrolled };
}

export async function handleWebhook(request: Request): Promise<Response> {
  const auth = await authenticateSignedBot(request);
  if (auth instanceof Response) return auth;
  return runWithUser(auth.user, () => handleWebhookForUser(auth));
}

async function handleWebhookForUser(auth: SignedBotContext): Promise<Response> {
  const { botId, body, replayId, pending, enrolled } = auth;
  const bot = findBotById(botId);
  if (body.type === "coverage") {
    if (pending || bot?.status !== "approved") {
      return Response.json({ error: "bot_not_approved" }, { status: 403 });
    }
    const { recordCoverageUpload } = await import("./coverage");
    return recordCoverageUpload(body.repo, body.coverage);
  }
  if (pending) {
    const recent = countRecentBotEvents(botId, new Date(Date.now() - 60_000).toISOString());
    if (recent >= PENDING_RATE_LIMIT) {
      return Response.json({ error: "pending_rate_limited" }, { status: 429 });
    }
  }

  const title = sanitizeText(body.title || body.type || "bot event", 120);
  insertEvent({
    id: replayId,
    botId,
    kind: pending ? "pending" : "webhook",
    title,
    detail: sanitizeText(body.detail || body.task || "", 240),
    repo: sanitizeText(body.repo, 100) || null,
    actor: bot?.name ?? botId,
    payload: { type: body.type ?? "event", pending },
  });

  upsertBotStatus(botId, sanitizeText(body.status, 40) || (pending ? "pending" : "online"), sanitizeText(body.task, 160) || null);

  if (!pending && body.usage) {
    addBotUsage(
      botId,
      Math.max(0, Math.trunc(Number(body.usage.tokens ?? 0))),
      Math.max(0, Math.trunc(Number(body.usage.requests ?? 0))),
      body.usage.costUsd === undefined ? null : Number(body.usage.costUsd),
    );
  }

  return Response.json({
    ok: true,
    enrolled,
    pending,
    botId,
    trustedForMetrics: !pending,
  });
}
