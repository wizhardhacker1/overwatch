import { encryptSecret, generateBotSecret, hashSecret } from "./crypto-secret";
import { createBotWithSecret, findBotById, loadBots, seedBotsIfEmpty } from "./registry";
import { sanitizeText } from "./safe";
import { deleteBotRow, getBotRow, setBotSecret, upsertBotRow } from "./store";

export function addBot(input: { name: string; role?: string; githubLogins?: string[]; branchPrefixes?: string[] }) {
  return createBotWithSecret({
    name: input.name,
    role: input.role,
    githubLogins: input.githubLogins,
    branchPrefixes: input.branchPrefixes,
    status: "approved",
  });
}

export function approveBot(id: string, name?: string) {
  seedBotsIfEmpty();
  const row = getBotRow(id);
  if (!row) throw new Error("not_found");
  upsertBotRow({
    id: row.id,
    name: sanitizeText(name ?? row.name, 60) || row.name,
    role: row.role,
    githubLogins: JSON.parse(row.github_logins) as string[],
    branchPrefixes: JSON.parse(row.branch_prefixes) as string[],
    status: "approved",
  });
  return findBotById(id);
}

export function renameBot(id: string, name: string) {
  const row = getBotRow(id);
  if (!row) throw new Error("not_found");
  upsertBotRow({
    id: row.id,
    name: sanitizeText(name, 60) || row.name,
    role: row.role,
    githubLogins: JSON.parse(row.github_logins) as string[],
    branchPrefixes: JSON.parse(row.branch_prefixes) as string[],
    status: row.status,
  });
  return findBotById(id);
}

export function removeBot(id: string) {
  if (!getBotRow(id)) throw new Error("not_found");
  deleteBotRow(id);
}

export function rotateBotSecret(id: string): string {
  const row = getBotRow(id);
  if (!row) throw new Error("not_found");
  const secret = generateBotSecret();
  setBotSecret(id, encryptSecret(secret), hashSecret(secret), false);
  return secret;
}

export function revokeBotSecret(id: string) {
  const row = getBotRow(id);
  if (!row) throw new Error("not_found");
  setBotSecret(id, null, null, true);
}

export function listBotsPublic() {
  return loadBots();
}
