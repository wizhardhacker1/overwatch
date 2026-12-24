import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

describe("setup script idempotency", () => {
  it("creates secrets once and never overwrites the encryption key", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ow-script-"));
    const envFile = path.join(dir, ".env");
    const script = path.join(process.cwd(), "overwatch-setup.sh");
    execFileSync("bash", [script], {
      env: { ...process.env, OVERWATCH_ENV_FILE: envFile, OVERWATCH_SETUP_SKIP_COMPOSE: "1" },
    });
    const first = fs.readFileSync(envFile, "utf8");
    const key = first.split("\n").find((line) => line.startsWith("OVERWATCH_ENCRYPTION_KEY="));
    expect(key).toBeTruthy();
    execFileSync("bash", [script], {
      env: { ...process.env, OVERWATCH_ENV_FILE: envFile, OVERWATCH_SETUP_SKIP_COMPOSE: "1" },
    });
    const second = fs.readFileSync(envFile, "utf8");
    expect(second.split("\n").find((line) => line.startsWith("OVERWATCH_ENCRYPTION_KEY="))).toBe(key);
    const mode = fs.statSync(envFile).mode & 0o777;
    expect(mode).toBe(0o600);
  });
});
