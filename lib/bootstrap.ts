import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { adminBootstrapPassword, adminBootstrapUser, optionalEnv, requireEncryptionKey } from "./env";
import { countUsers, createUser } from "./users";
import { getDb, kvGet, kvSet } from "./store";
import { syncAdminPasswordIfRequested } from "./admin-reset";

export type BootState = {
  ready: boolean;
  needsSetup: boolean;
  setupTokenPath: string | null;
};

let booted = false;

function dataDir(): string {
  const dir = optionalEnv("OVERWATCH_DATA_DIR") ?? path.join(process.cwd(), "data");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function setupTokenFile(): string {
  return path.join(dataDir(), "setup-token");
}

function isBusy(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /database is locked|SQLITE_BUSY/i.test(message);
}

export async function bootstrap(): Promise<BootState> {
  requireEncryptionKey();
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      getDb();
      break;
    } catch (error) {
      if (!isBusy(error) || attempt === 7) throw error;
      await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
    }
  }
  if (countUsers() > 0) {
    await syncAdminPasswordIfRequested();
    booted = true;
    return { ready: true, needsSetup: false, setupTokenPath: null };
  }

  const user = adminBootstrapUser();
  const password = adminBootstrapPassword();
  if (user && password) {
    await createUser({ username: user, password, role: "admin" });
    booted = true;
    return { ready: true, needsSetup: false, setupTokenPath: null };
  }

  const file = setupTokenFile();
  if (!fs.existsSync(file)) {
    const token = randomBytes(24).toString("base64url");
    fs.writeFileSync(file, token, { mode: 0o600 });
    kvSet("setup_token_hash_hint", token.slice(-4));
  }
  booted = true;
  return { ready: false, needsSetup: true, setupTokenPath: file };
}

export function readSetupToken(): string | null {
  try {
    return fs.readFileSync(setupTokenFile(), "utf8").trim();
  } catch {
    return null;
  }
}

export function consumeSetupToken() {
  try {
    fs.unlinkSync(setupTokenFile());
  } catch {
    /* ignore */
  }
}

export function isBooted() {
  return booted;
}

export function needsSetup(): boolean {
  return countUsers() === 0;
}

export function setupHint(): string | null {
  return kvGet("setup_token_hash_hint");
}
