import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { argon2id } from "hash-wasm";

const dataDir = process.env.OVERWATCH_DATA_DIR || "/data";
const dbPath = path.join(dataDir, "overwatch.sqlite");
const username = (process.env.OVERWATCH_ADMIN_USER || "admin").toLowerCase();
const password = process.env.OVERWATCH_RESET_PASSWORD || process.env.OVERWATCH_ADMIN_PASSWORD || "";

if (!password || password.length < 12) {
  console.error("Set OVERWATCH_ADMIN_PASSWORD or OVERWATCH_RESET_PASSWORD to at least 12 characters.");
  process.exit(1);
}
if (!fs.existsSync(dbPath)) {
  console.error("Admin database was not found.");
  process.exit(1);
}

const hash = await argon2id({
  password,
  salt: randomBytes(16),
  parallelism: 1,
  iterations: 2,
  memorySize: 19456,
  hashLength: 32,
  outputType: "encoded",
});

const db = new DatabaseSync(dbPath);
db.exec("PRAGMA busy_timeout = 5000;");
db.exec("PRAGMA journal_mode = WAL;");
const user = db.prepare("SELECT id, role FROM users WHERE username = ?").get(username);
if (!user || user.role !== "admin") {
  console.error("Admin user was not found.");
  process.exit(1);
}
db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hash, user.id);
db.prepare("DELETE FROM sessions WHERE user_id = ?").run(user.id);
console.log(`Admin password updated for ${username}. Existing sessions were revoked.`);
