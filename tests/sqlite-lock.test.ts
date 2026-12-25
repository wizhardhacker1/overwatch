import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { bootstrap } from "../lib/bootstrap";
import { resetStoreForTests } from "../lib/store";

describe("sqlite startup lock", () => {
  it("opens the database while another connection briefly holds a write lock", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ow-lock-"));
    process.env.OVERWATCH_DATA_DIR = dir;
    process.env.OVERWATCH_ENCRYPTION_KEY = "test-overwatch-encryption-key-32chars";
    process.env.OVERWATCH_ADMIN_USER = "admin";
    process.env.OVERWATCH_ADMIN_PASSWORD = "correct-horse-battery";
    const file = path.join(dir, "overwatch.sqlite");
    const locker = new DatabaseSync(file);
    locker.exec("PRAGMA busy_timeout = 5000;");
    locker.exec("CREATE TABLE IF NOT EXISTS lock_probe (id INTEGER)");
    locker.exec("BEGIN IMMEDIATE");
    resetStoreForTests(file);
    const started = bootstrap();
    await new Promise((resolve) => setTimeout(resolve, 300));
    locker.exec("COMMIT");
    locker.close();
    const state = await started;
    expect(state.ready).toBe(true);
  });
});
