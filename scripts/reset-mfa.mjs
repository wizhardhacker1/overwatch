import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const dataDir = process.env.OVERWATCH_DATA_DIR || "/data";
const dbPath = path.join(dataDir, "overwatch.sqlite");
const username = (process.argv[2] || process.env.OVERWATCH_MFA_USER || process.env.OVERWATCH_ADMIN_USER || "admin").toLowerCase();

if (!fs.existsSync(dbPath)) {
  console.error("Database was not found.");
  process.exit(1);
}

const db = new DatabaseSync(dbPath);
db.exec("PRAGMA busy_timeout = 5000;");
db.exec("PRAGMA journal_mode = WAL;");

function columnExists(table, column) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some((row) => row.name === column);
}

if (!columnExists("users", "totp_enabled")) {
  console.error("MFA is not enabled on this install yet. Start the updated app once so migrations can run.");
  process.exit(1);
}

db.exec(`
  CREATE TABLE IF NOT EXISTS mfa_recovery_codes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    used_at TEXT
  );
  CREATE TABLE IF NOT EXISTS mfa_pending (
    id_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    purpose TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS mfa_audit (
    id TEXT PRIMARY KEY,
    actor_id TEXT,
    target_user_id TEXT NOT NULL,
    action TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
`);

const user = db.prepare("SELECT id, username FROM users WHERE username = ?").get(username);
if (!user) {
  console.error("User was not found.");
  process.exit(1);
}

db.prepare(
  "UPDATE users SET totp_secret_enc = NULL, totp_pending_enc = NULL, totp_enabled = 0, totp_last_step = NULL WHERE id = ?",
).run(user.id);
db.prepare("DELETE FROM mfa_recovery_codes WHERE user_id = ?").run(user.id);
db.prepare("DELETE FROM mfa_pending WHERE user_id = ?").run(user.id);
db.prepare("DELETE FROM sessions WHERE user_id = ?").run(user.id);
db.prepare("INSERT INTO mfa_audit(id, actor_id, target_user_id, action, detail, created_at) VALUES(?, NULL, ?, ?, ?, ?)").run(
  randomBytes(12).toString("hex"),
  user.id,
  "cli_reset",
  user.username,
  new Date().toISOString(),
);
console.log(`MFA cleared for ${user.username}. Existing sessions were revoked.`);
