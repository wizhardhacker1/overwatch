import fs from "node:fs";
import path from "node:path";
import { encryptSecret, generateBotSecret, hashSecret } from "./crypto-secret";
import { optionalEnv } from "./env";
import { sanitizeText } from "./safe";
import { getBotRow, listBotRows, upsertBotRow, type BotRow } from "./store";

export type BotConfig = {
  id: string;
  name: string;
  role: string;
  githubLogins: string[];
  branchPrefixes: string[];
  status: "approved" | "pending" | "rejected";
  secretRevoked: boolean;
  hasSecret: boolean;
};

export type ProductConfig = {
  id: string;
  name: string;
  repos: string[];
};

function parseList(raw: string): string[] {
  try {
    const value = JSON.parse(raw) as unknown;
    return Array.isArray(value) ? value.map((item) => String(item)) : [];
  } catch {
    return [];
  }
}

export function rowToBot(row: BotRow): BotConfig {
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    githubLogins: parseList(row.github_logins).map((login) => login.toLowerCase()),
    branchPrefixes: parseList(row.branch_prefixes).map((prefix) => prefix.toLowerCase()),
    status: row.status,
    secretRevoked: Boolean(row.secret_revoked),
    hasSecret: Boolean(row.secret_enc) && !row.secret_revoked,
  };
}

const SEED_BOTS = [
  {
    id: "elon",
    name: "Elon",
    role: "AI coding bot",
    githubLogins: ["cursor", "cursoragent", "cursor[bot]", "elon"],
    branchPrefixes: ["cursor/", "elon/"],
  },
  {
    id: "mochi",
    name: "Mochi",
    role: "Review and triage bot",
    githubLogins: ["mochi", "mochi[bot]"],
    branchPrefixes: ["mochi/"],
  },
  {
    id: "dr-eggbot",
    name: "dr eggbot",
    role: "Release and ops bot",
    githubLogins: ["dr-eggbot", "eggbot", "dreggbot"],
    branchPrefixes: ["eggbot/", "dr-eggbot/"],
  },
];

export function seedBotsIfEmpty() {
  if (listBotRows().length > 0) return;
  for (const bot of SEED_BOTS) {
    upsertBotRow({
      ...bot,
      status: "approved",
      secretEnc: null,
      secretHash: null,
      secretRevoked: false,
    });
  }
}

export function loadBots(): BotConfig[] {
  seedBotsIfEmpty();
  return listBotRows().map(rowToBot);
}

export function loadApprovedBots(): BotConfig[] {
  return loadBots().filter((bot) => bot.status === "approved");
}

export function findBotById(id: string): BotConfig | undefined {
  seedBotsIfEmpty();
  const row = getBotRow(id.toLowerCase());
  return row ? rowToBot(row) : undefined;
}

export function matchBotForActor(actor: string | null | undefined, branch?: string | null): BotConfig | undefined {
  const login = (actor ?? "").toLowerCase();
  const ref = (branch ?? "").toLowerCase();
  return loadApprovedBots().find((bot) => {
    if (login && bot.githubLogins.includes(login)) return true;
    if (ref && bot.branchPrefixes.some((prefix) => ref.startsWith(prefix))) return true;
    return false;
  });
}

export function slugifyBotId(name: string): string {
  const slug = sanitizeText(name, 40)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return slug || `bot-${Date.now().toString(36)}`;
}

export function createBotWithSecret(input: {
  id?: string;
  name: string;
  role?: string;
  githubLogins?: string[];
  branchPrefixes?: string[];
  status?: "approved" | "pending";
}): { bot: BotConfig; secret: string } {
  seedBotsIfEmpty();
  const id = slugifyBotId(input.id || input.name);
  if (getBotRow(id)) {
    throw new Error("bot_exists");
  }
  const secret = generateBotSecret();
  upsertBotRow({
    id,
    name: sanitizeText(input.name, 60) || id,
    role: sanitizeText(input.role ?? "", 80),
    githubLogins: (input.githubLogins ?? []).map((login) => sanitizeText(login, 80).toLowerCase()),
    branchPrefixes: (input.branchPrefixes ?? []).map((prefix) => sanitizeText(prefix, 40).toLowerCase()),
    status: input.status ?? "approved",
    secretEnc: encryptSecret(secret),
    secretHash: hashSecret(secret),
    secretRevoked: false,
  });
  return { bot: findBotById(id)!, secret };
}

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

export function loadProducts(): ProductConfig[] {
  const file = optionalEnv("PRODUCTS_CONFIG") ?? path.join(process.cwd(), "config", "products.json");
  const parsed = readJson<{ products?: ProductConfig[] }>(file, { products: [] });
  return (parsed.products ?? []).map((product) => ({
    id: sanitizeText(product.id, 40),
    name: sanitizeText(product.name, 80),
    repos: (product.repos ?? []).map((repo) => sanitizeText(repo, 100)),
  }));
}
