import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { optionalEnv } from "./env";
import { currentUser, requireUserId } from "./request-context";

const RETENTION_DAYS = 30;
const MAX_EVENTS = 5000;
const MAX_USAGE_ROWS = 20000;

let db: DatabaseSync | null = null;

function dbPath(): string {
  const dir = optionalEnv("OVERWATCH_DATA_DIR") ?? path.join(process.cwd(), "data");
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, "overwatch.sqlite");
}

export function configureSqlite(database: DatabaseSync) {
  database.exec("PRAGMA busy_timeout = 5000;");
  database.exec("PRAGMA journal_mode = WAL;");
}

function openDb(): DatabaseSync {
  const database = new DatabaseSync(dbPath());
  try {
    configureSqlite(database);
    database.exec(`
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      bot_id TEXT,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT,
      repo TEXT,
      actor TEXT,
      payload TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS bot_status (
      bot_id TEXT PRIMARY KEY,
      status TEXT NOT NULL,
      current_task TEXT,
      last_seen TEXT NOT NULL,
      meta TEXT
    );
    CREATE TABLE IF NOT EXISTS bot_usage (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bot_id TEXT NOT NULL,
      day TEXT NOT NULL,
      tokens INTEGER NOT NULL DEFAULT 0,
      requests INTEGER NOT NULL DEFAULT 0,
      cost_usd REAL,
      reported_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS llm_usage (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      provider TEXT NOT NULL,
      model TEXT NOT NULL,
      prompt_tokens INTEGER NOT NULL,
      completion_tokens INTEGER NOT NULL,
      cached INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS replay (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS kv (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS bots (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT '',
      github_logins TEXT NOT NULL DEFAULT '[]',
      branch_prefixes TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'approved',
      secret_enc TEXT,
      secret_hash TEXT,
      secret_revoked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_events_created ON events(created_at);
    CREATE INDEX IF NOT EXISTS idx_bot_usage_day ON bot_usage(bot_id, day);
  `);
    migrate(database);
    return database;
  } catch (error) {
    database.close();
    throw error;
  }
}

export function getDb(): DatabaseSync {
  if (db) return db;
  db = openDb();
  return db;
}

function columnExists(database: DatabaseSync, table: string, column: string): boolean {
  const rows = database.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return rows.some((row) => row.name === column);
}

function migrate(database: DatabaseSync) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      disabled INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS login_guard (
      key TEXT PRIMARY KEY,
      failures INTEGER NOT NULL,
      locked_until TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS user_secrets (
      user_id TEXT PRIMARY KEY,
      github_token_enc TEXT,
      github_token_last4 TEXT,
      github_login TEXT,
      llm_key_enc TEXT,
      llm_key_last4 TEXT,
      bitbucket_token_enc TEXT,
      bitbucket_token_last4 TEXT,
      bitbucket_user TEXT,
      jira_token_enc TEXT,
      jira_token_last4 TEXT,
      jira_email TEXT,
      jira_base TEXT
    );
    CREATE TABLE IF NOT EXISTS health_probes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS incidents (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      opened_at TEXT NOT NULL,
      restored_at TEXT
    );
    CREATE TABLE IF NOT EXISTS coverage_uploads (
      user_id TEXT NOT NULL,
      repo TEXT NOT NULL,
      coverage REAL NOT NULL,
      uploaded_at TEXT NOT NULL,
      PRIMARY KEY (user_id, repo)
    );
    CREATE TABLE IF NOT EXISTS user_kv (
      user_id TEXT NOT NULL,
      key TEXT NOT NULL,
      value TEXT NOT NULL,
      PRIMARY KEY (user_id, key)
    );
    CREATE TABLE IF NOT EXISTS roadmap_items (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL,
      start_date TEXT,
      end_date TEXT,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL,
      repos_json TEXT NOT NULL DEFAULT '[]',
      owners_json TEXT NOT NULL DEFAULT '[]',
      links_json TEXT NOT NULL DEFAULT '[]',
      environments_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS project_members (
      project_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      PRIMARY KEY (project_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS project_features (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'medium',
      status TEXT NOT NULL,
      owner TEXT,
      target_date TEXT,
      start_date TEXT,
      progress INTEGER NOT NULL DEFAULT 0,
      linked_repo TEXT,
      linked_issue TEXT,
      jira_key TEXT,
      kind TEXT NOT NULL DEFAULT 'feature',
      votes INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS project_votes (
      feature_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      PRIMARY KEY (feature_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS cicd_templates (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      slug TEXT NOT NULL,
      name TEXT NOT NULL,
      version INTEGER NOT NULL,
      yaml TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (user_id, slug, version)
    );
    CREATE TABLE IF NOT EXISTS cicd_rollouts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      strategy TEXT NOT NULL,
      stages TEXT NOT NULL,
      max_error_rate REAL NOT NULL,
      max_p95_ms INTEGER NOT NULL,
      health_url TEXT NOT NULL,
      repo TEXT NOT NULL,
      workflow TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS cicd_gitops (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      repo TEXT NOT NULL,
      branch TEXT NOT NULL,
      manifest_path TEXT NOT NULL,
      cluster TEXT NOT NULL,
      namespace TEXT NOT NULL,
      tool TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS cicd_gates (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      environment TEXT NOT NULL,
      window_start TEXT NOT NULL,
      window_end TEXT NOT NULL,
      approvers TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (user_id, environment)
    );
    CREATE TABLE IF NOT EXISTS cicd_promotions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      environment TEXT NOT NULL,
      status TEXT NOT NULL,
      requested_by TEXT NOT NULL,
      decided_by TEXT,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      decided_at TEXT
    );
    CREATE TABLE IF NOT EXISTS cicd_audit (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      detail TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS cicd_flaky (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      repo TEXT NOT NULL,
      test_name TEXT NOT NULL,
      status TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS cicd_sync_log (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      target_id TEXT NOT NULL,
      status TEXT NOT NULL,
      detail TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  const addUserId = (table: string) => {
    if (!columnExists(database, table, "user_id")) {
      database.exec(`ALTER TABLE ${table} ADD COLUMN user_id TEXT`);
    }
  };
  addUserId("events");
  addUserId("bot_usage");
  addUserId("llm_usage");
  addUserId("bots");
  if (!columnExists(database, "users", "daily_token_budget")) {
    database.exec("ALTER TABLE users ADD COLUMN daily_token_budget INTEGER");
  }
  if (!columnExists(database, "users", "totp_secret_enc")) {
    database.exec("ALTER TABLE users ADD COLUMN totp_secret_enc TEXT");
  }
  if (!columnExists(database, "users", "totp_pending_enc")) {
    database.exec("ALTER TABLE users ADD COLUMN totp_pending_enc TEXT");
  }
  if (!columnExists(database, "users", "totp_enabled")) {
    database.exec("ALTER TABLE users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0");
  }
  if (!columnExists(database, "users", "totp_last_step")) {
    database.exec("ALTER TABLE users ADD COLUMN totp_last_step INTEGER");
  }
  if (!columnExists(database, "users", "must_change_password")) {
    database.exec("ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0");
  }
  database.exec(`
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
    CREATE TABLE IF NOT EXISTS admin_audit (
      id TEXT PRIMARY KEY,
      actor_id TEXT,
      target_user_id TEXT,
      action TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_mfa_recovery_user ON mfa_recovery_codes(user_id);
    CREATE INDEX IF NOT EXISTS idx_mfa_pending_user ON mfa_pending(user_id);
  `);
  for (const column of [
    "bitbucket_token_enc",
    "bitbucket_token_last4",
    "bitbucket_user",
    "jira_token_enc",
    "jira_token_last4",
    "jira_email",
    "jira_base",
  ]) {
    if (!columnExists(database, "user_secrets", column)) {
      database.exec(`ALTER TABLE user_secrets ADD COLUMN ${column} TEXT`);
    }
  }

  const botsSql = database.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='bots'").get() as
    | { sql: string }
    | undefined;
  if (botsSql && !botsSql.sql.includes("PRIMARY KEY (user_id, id)")) {
    database.exec(`
      CREATE TABLE bots_v2 (
        user_id TEXT NOT NULL,
        id TEXT NOT NULL,
        name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT '',
        github_logins TEXT NOT NULL DEFAULT '[]',
        branch_prefixes TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'approved',
        secret_enc TEXT,
        secret_hash TEXT,
        secret_revoked INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, id)
      );
      INSERT OR IGNORE INTO bots_v2(user_id, id, name, role, github_logins, branch_prefixes, status, secret_enc, secret_hash, secret_revoked, created_at, updated_at)
      SELECT COALESCE(user_id, 'legacy'), id, name, role, github_logins, branch_prefixes, status, secret_enc, secret_hash, secret_revoked, created_at, updated_at FROM bots;
      DROP TABLE bots;
      ALTER TABLE bots_v2 RENAME TO bots;
    `);
  }

  const statusSql = database.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='bot_status'").get() as
    | { sql: string }
    | undefined;
  if (statusSql && !statusSql.sql.includes("PRIMARY KEY (user_id, bot_id)")) {
    database.exec(`
      CREATE TABLE bot_status_v2 (
        user_id TEXT NOT NULL,
        bot_id TEXT NOT NULL,
        status TEXT NOT NULL,
        current_task TEXT,
        last_seen TEXT NOT NULL,
        meta TEXT,
        PRIMARY KEY (user_id, bot_id)
      );
      INSERT OR IGNORE INTO bot_status_v2(user_id, bot_id, status, current_task, last_seen, meta)
      SELECT 'legacy', bot_id, status, current_task, last_seen, meta FROM bot_status;
      DROP TABLE bot_status;
      ALTER TABLE bot_status_v2 RENAME TO bot_status;
    `);
  }

  database.exec(`
    CREATE INDEX IF NOT EXISTS idx_project_features_project ON project_features(project_id);
    CREATE INDEX IF NOT EXISTS idx_roadmap_items_user ON roadmap_items(user_id);
    CREATE INDEX IF NOT EXISTS idx_projects_owner ON projects(owner_id);
    CREATE INDEX IF NOT EXISTS idx_health_probes_user ON health_probes(user_id);
    CREATE INDEX IF NOT EXISTS idx_incidents_user ON incidents(user_id);
  `);
  database.prepare("INSERT OR IGNORE INTO schema_migrations(id, applied_at) VALUES(?, ?)").run("001_multi_user", new Date().toISOString());
  database.prepare("INSERT OR IGNORE INTO schema_migrations(id, applied_at) VALUES(?, ?)").run("002_totp_mfa", new Date().toISOString());
  database.prepare("INSERT OR IGNORE INTO schema_migrations(id, applied_at) VALUES(?, ?)").run("003_admin_users", new Date().toISOString());
}

export function resetStoreForTests(filePath?: string) {
  if (db) {
    try {
      db.close();
    } catch {
      /* ignore */
    }
    db = null;
  }
  if (filePath) {
    process.env.OVERWATCH_DATA_DIR = path.dirname(filePath);
  }
}

export function kvGet(key: string): string | null {
  const row = getDb().prepare("SELECT value FROM kv WHERE key = ?").get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

export function kvSet(key: string, value: string) {
  getDb().prepare("INSERT INTO kv(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
}

export function userKvGet(key: string): string | null {
  const row = getDb().prepare("SELECT value FROM user_kv WHERE user_id = ? AND key = ?").get(requireUserId(), key) as
    | { value: string }
    | undefined;
  return row?.value ?? null;
}

export function userKvSet(key: string, value: string) {
  getDb()
    .prepare(
      "INSERT INTO user_kv(user_id, key, value) VALUES(?, ?, ?) ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value",
    )
    .run(requireUserId(), key, value);
}

export function rememberReplay(id: string, now = new Date()): boolean {
  const existing = getDb().prepare("SELECT id FROM replay WHERE id = ?").get(id);
  if (existing) return false;
  getDb().prepare("INSERT INTO replay(id, created_at) VALUES(?, ?)").run(id, now.toISOString());
  return true;
}

export function insertEvent(event: {
  id: string;
  botId?: string | null;
  kind: string;
  title: string;
  detail?: string | null;
  repo?: string | null;
  actor?: string | null;
  payload?: unknown;
  createdAt?: string;
}) {
  getDb()
    .prepare(
      `INSERT OR REPLACE INTO events(id, user_id, bot_id, kind, title, detail, repo, actor, payload, created_at)
       VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      event.id,
      currentUser()?.id ?? "system",
      event.botId ?? null,
      event.kind,
      event.title,
      event.detail ?? null,
      event.repo ?? null,
      event.actor ?? null,
      event.payload ? JSON.stringify(event.payload) : null,
      event.createdAt ?? new Date().toISOString(),
    );
  enforceRetention();
}

export function listEvents(limit = 50, botId?: string) {
  const userId = requireUserId();
  if (botId) {
    return getDb()
      .prepare("SELECT * FROM events WHERE user_id = ? AND bot_id = ? ORDER BY created_at DESC LIMIT ?")
      .all(userId, botId, limit) as Array<Record<string, unknown>>;
  }
  return getDb()
    .prepare("SELECT * FROM events WHERE user_id = ? ORDER BY created_at DESC LIMIT ?")
    .all(userId, limit) as Array<Record<string, unknown>>;
}

export function upsertBotStatus(botId: string, status: string, currentTask: string | null, lastSeen = new Date().toISOString()) {
  getDb()
    .prepare(
      `INSERT INTO bot_status(user_id, bot_id, status, current_task, last_seen)
       VALUES(?, ?, ?, ?, ?)
       ON CONFLICT(user_id, bot_id) DO UPDATE SET status = excluded.status, current_task = excluded.current_task, last_seen = excluded.last_seen`,
    )
    .run(requireUserId(), botId, status, currentTask, lastSeen);
}

export function getBotStatus(botId: string) {
  return getDb().prepare("SELECT * FROM bot_status WHERE user_id = ? AND bot_id = ?").get(requireUserId(), botId) as
    | { bot_id: string; status: string; current_task: string | null; last_seen: string }
    | undefined;
}

export function listBotStatus() {
  return getDb().prepare("SELECT * FROM bot_status WHERE user_id = ?").all(requireUserId()) as Array<{
    bot_id: string;
    status: string;
    current_task: string | null;
    last_seen: string;
  }>;
}

export function addBotUsage(botId: string, tokens: number, requests: number, costUsd: number | null, at = new Date()) {
  const day = at.toISOString().slice(0, 10);
  getDb()
    .prepare("INSERT INTO bot_usage(user_id, bot_id, day, tokens, requests, cost_usd, reported_at) VALUES(?, ?, ?, ?, ?, ?, ?)")
    .run(requireUserId(), botId, day, tokens, requests, costUsd, at.toISOString());
  enforceRetention();
}

export function botUsageByDay(days = 14) {
  return getDb()
    .prepare(
      `SELECT bot_id, day, SUM(tokens) as tokens, SUM(requests) as requests, SUM(cost_usd) as cost_usd
       FROM bot_usage
       WHERE user_id = ? AND day >= date('now', ?)
       GROUP BY bot_id, day
       ORDER BY day ASC`,
    )
    .all(requireUserId(), `-${days} days`) as Array<{ bot_id: string; day: string; tokens: number; requests: number; cost_usd: number | null }>;
}

export function botUsageTotals() {
  return getDb()
    .prepare(
      `SELECT bot_id, SUM(tokens) as tokens, SUM(requests) as requests, SUM(cost_usd) as cost_usd
       FROM bot_usage WHERE user_id = ? GROUP BY bot_id`,
    )
    .all(requireUserId()) as Array<{ bot_id: string; tokens: number; requests: number; cost_usd: number | null }>;
}

export function addLlmUsage(
  provider: string,
  model: string,
  promptTokens: number,
  completionTokens: number,
  cached = false,
  userId = requireUserId(),
) {
  getDb()
    .prepare(
      "INSERT INTO llm_usage(user_id, provider, model, prompt_tokens, completion_tokens, cached, created_at) VALUES(?, ?, ?, ?, ?, ?, ?)",
    )
    .run(userId, provider, model, promptTokens, completionTokens, cached ? 1 : 0, new Date().toISOString());
  enforceRetention();
}

export function llmUsageTotals() {
  const row = getDb()
    .prepare(
      `SELECT
         COALESCE(SUM(prompt_tokens), 0) as prompt_tokens,
         COALESCE(SUM(completion_tokens), 0) as completion_tokens,
         COALESCE(SUM(CASE WHEN cached = 0 THEN 1 ELSE 0 END), 0) as requests,
         COALESCE(SUM(cached), 0) as cached_hits
       FROM llm_usage WHERE user_id = ?`,
    )
    .get(requireUserId()) as { prompt_tokens: number; completion_tokens: number; requests: number; cached_hits: number };
  return {
    promptTokens: Number(row.prompt_tokens),
    completionTokens: Number(row.completion_tokens),
    totalTokens: Number(row.prompt_tokens) + Number(row.completion_tokens),
    requests: Number(row.requests),
    cachedHits: Number(row.cached_hits),
  };
}

export function llmUsageByDay(days = 14) {
  return getDb()
    .prepare(
      `SELECT substr(created_at, 1, 10) as day,
              SUM(prompt_tokens + completion_tokens) as tokens,
              SUM(CASE WHEN cached = 0 THEN 1 ELSE 0 END) as requests
       FROM llm_usage
       WHERE user_id = ? AND created_at >= datetime('now', ?)
       GROUP BY day
       ORDER BY day ASC`,
    )
    .all(requireUserId(), `-${days} days`) as Array<{ day: string; tokens: number; requests: number }>;
}

export function llmUsageToday(userId = requireUserId()): number {
  const row = getDb()
    .prepare(
      `SELECT COALESCE(SUM(prompt_tokens + completion_tokens), 0) as tokens
       FROM llm_usage
       WHERE user_id = ? AND substr(created_at, 1, 10) = date('now')`,
    )
    .get(userId) as { tokens: number };
  return Number(row.tokens);
}

export function userDailyTokenBudget(userId = requireUserId()): number | null {
  const row = getDb().prepare("SELECT daily_token_budget FROM users WHERE id = ?").get(userId) as
    | { daily_token_budget: number | null }
    | undefined;
  if (row?.daily_token_budget == null) return null;
  return Number(row.daily_token_budget);
}

export function setUserDailyTokenBudget(userId: string, budget: number | null) {
  getDb().prepare("UPDATE users SET daily_token_budget = ? WHERE id = ?").run(budget, userId);
}

export function llmUsageByUser() {
  return getDb()
    .prepare(
      `SELECT u.id as user_id, u.username, u.daily_token_budget as daily_token_budget,
              COALESCE(SUM(l.prompt_tokens), 0) as prompt_tokens,
              COALESCE(SUM(l.completion_tokens), 0) as completion_tokens,
              COALESCE(SUM(CASE WHEN l.cached = 0 THEN 1 ELSE 0 END), 0) as requests,
              COALESCE(SUM(l.cached), 0) as cached_hits
       FROM users u
       LEFT JOIN llm_usage l ON l.user_id = u.id
       GROUP BY u.id, u.username, u.daily_token_budget
       ORDER BY u.username ASC`,
    )
    .all() as Array<{
    user_id: string;
    username: string;
    daily_token_budget: number | null;
    prompt_tokens: number;
    completion_tokens: number;
    requests: number;
    cached_hits: number;
  }>;
}

export type BotRow = {
  id: string;
  name: string;
  role: string;
  github_logins: string;
  branch_prefixes: string;
  status: "approved" | "pending" | "rejected";
  secret_enc: string | null;
  secret_hash: string | null;
  secret_revoked: number;
  created_at: string;
  updated_at: string;
};

export function listBotRows(): BotRow[] {
  return getDb().prepare("SELECT * FROM bots WHERE user_id = ? ORDER BY name ASC").all(requireUserId()) as BotRow[];
}

export function getBotRow(id: string): BotRow | undefined {
  return getDb().prepare("SELECT * FROM bots WHERE user_id = ? AND id = ?").get(requireUserId(), id) as BotRow | undefined;
}

export function upsertBotRow(row: {
  id: string;
  name: string;
  role: string;
  githubLogins: string[];
  branchPrefixes: string[];
  status: "approved" | "pending" | "rejected";
  secretEnc?: string | null;
  secretHash?: string | null;
  secretRevoked?: boolean;
}) {
  const now = new Date().toISOString();
  const existing = getBotRow(row.id);
  if (!existing) {
    getDb()
      .prepare(
        `INSERT INTO bots(user_id, id, name, role, github_logins, branch_prefixes, status, secret_enc, secret_hash, secret_revoked, created_at, updated_at)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        requireUserId(),
        row.id,
        row.name,
        row.role,
        JSON.stringify(row.githubLogins),
        JSON.stringify(row.branchPrefixes),
        row.status,
        row.secretEnc ?? null,
        row.secretHash ?? null,
        row.secretRevoked ? 1 : 0,
        now,
        now,
      );
    return;
  }
  getDb()
    .prepare(
      `UPDATE bots SET name = ?, role = ?, github_logins = ?, branch_prefixes = ?, status = ?,
        secret_enc = COALESCE(?, secret_enc), secret_hash = COALESCE(?, secret_hash),
        secret_revoked = ?, updated_at = ? WHERE user_id = ? AND id = ?`,
    )
    .run(
      row.name,
      row.role,
      JSON.stringify(row.githubLogins),
      JSON.stringify(row.branchPrefixes),
      row.status,
      row.secretEnc ?? null,
      row.secretHash ?? null,
      row.secretRevoked === undefined ? existing.secret_revoked : row.secretRevoked ? 1 : 0,
      now,
      requireUserId(),
      row.id,
    );
}

export function setBotSecret(id: string, secretEnc: string | null, secretHash: string | null, revoked: boolean) {
  getDb()
    .prepare("UPDATE bots SET secret_enc = ?, secret_hash = ?, secret_revoked = ?, updated_at = ? WHERE user_id = ? AND id = ?")
    .run(secretEnc, secretHash, revoked ? 1 : 0, new Date().toISOString(), requireUserId(), id);
}

export function deleteBotRow(id: string) {
  getDb().prepare("DELETE FROM bots WHERE user_id = ? AND id = ?").run(requireUserId(), id);
  getDb().prepare("DELETE FROM bot_status WHERE user_id = ? AND bot_id = ?").run(requireUserId(), id);
}

export function countRecentBotEvents(botId: string, sinceIso: string): number {
  const row = getDb()
    .prepare("SELECT COUNT(*) as n FROM events WHERE user_id = ? AND bot_id = ? AND created_at >= ?")
    .get(requireUserId(), botId, sinceIso) as { n: number };
  return Number(row.n);
}

export type RoadmapRow = {
  id: string;
  user_id: string;
  title: string;
  status: string;
  start_date: string | null;
  end_date: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export function listRoadmapRows(): RoadmapRow[] {
  return getDb()
    .prepare("SELECT * FROM roadmap_items WHERE user_id = ? ORDER BY updated_at DESC")
    .all(requireUserId()) as RoadmapRow[];
}

export function getRoadmapRow(id: string): RoadmapRow | undefined {
  return getDb().prepare("SELECT * FROM roadmap_items WHERE id = ?").get(id) as RoadmapRow | undefined;
}

export function upsertRoadmapRow(row: {
  id: string;
  title: string;
  status: string;
  startDate?: string | null;
  endDate?: string | null;
  notes?: string | null;
}) {
  const now = new Date().toISOString();
  const existing = getRoadmapRow(row.id);
  if (existing && existing.user_id !== requireUserId()) {
    throw new Error("forbidden");
  }
  if (!existing) {
    getDb()
      .prepare(
        `INSERT INTO roadmap_items(id, user_id, title, status, start_date, end_date, notes, created_at, updated_at)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(row.id, requireUserId(), row.title, row.status, row.startDate ?? null, row.endDate ?? null, row.notes ?? null, now, now);
    return;
  }
  getDb()
    .prepare(
      "UPDATE roadmap_items SET title = ?, status = ?, start_date = ?, end_date = ?, notes = ?, updated_at = ? WHERE id = ? AND user_id = ?",
    )
    .run(row.title, row.status, row.startDate ?? null, row.endDate ?? null, row.notes ?? null, now, row.id, requireUserId());
}

export function deleteRoadmapRow(id: string) {
  const existing = getRoadmapRow(id);
  if (!existing) return;
  if (existing.user_id !== requireUserId()) throw new Error("forbidden");
  getDb().prepare("DELETE FROM roadmap_items WHERE id = ? AND user_id = ?").run(id, requireUserId());
}

function enforceRetention() {
  const database = getDb();
  database.prepare("DELETE FROM events WHERE created_at < datetime('now', ?)").run(`-${RETENTION_DAYS} days`);
  database.prepare("DELETE FROM replay WHERE created_at < datetime('now', '-2 days')").run();
  database.prepare("DELETE FROM bot_usage WHERE reported_at < datetime('now', ?)").run(`-${RETENTION_DAYS} days`);
  database.prepare("DELETE FROM llm_usage WHERE created_at < datetime('now', ?)").run(`-${RETENTION_DAYS} days`);
  database.exec(`DELETE FROM events WHERE id NOT IN (SELECT id FROM events ORDER BY created_at DESC LIMIT ${MAX_EVENTS})`);
  database.exec(
    `DELETE FROM bot_usage WHERE id NOT IN (SELECT id FROM bot_usage ORDER BY reported_at DESC LIMIT ${MAX_USAGE_ROWS})`,
  );
}
