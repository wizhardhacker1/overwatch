import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const script = path.join(process.cwd(), "overwatch-setup.sh");

function writeStub(dir: string, name: string, body: string) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, `#!/usr/bin/env bash\n${body}\n`, { mode: 0o755 });
}

function runSetup(binDir: string, extraEnv: Record<string, string> = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ow-script-"));
  const envFile = path.join(dir, ".env");
  const dockerRoot = path.join(dir, "docker-root");
  fs.mkdirSync(dockerRoot);
  try {
    const stdout = execFileSync("bash", [script], {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${binDir}:${process.env.PATH ?? ""}`,
        OVERWATCH_ENV_FILE: envFile,
        OVERWATCH_SETUP_PREFLIGHT_ONLY: "1",
        OVERWATCH_SETUP_MIN_FREE_GB: "0",
        OVERWATCH_DOCKER_ROOT_OVERRIDE: dockerRoot,
        ...extraEnv,
      },
    });
    return { status: 0, stdout, stderr: "", envFile };
  } catch (error) {
    const err = error as { status?: number; stdout?: string; stderr?: string };
    return { status: err.status ?? 1, stdout: err.stdout ?? "", stderr: err.stderr ?? "", envFile };
  }
}

describe("setup script idempotency", () => {
  it("creates secrets once and never overwrites the encryption key", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ow-script-"));
    const envFile = path.join(dir, ".env");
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
    expect(first).not.toMatch(/OVERWATCH_ENCRYPTION_KEY=$/m);
  });
});

describe("setup compose detection", () => {
  it("prefers the docker compose plugin", () => {
    const bin = fs.mkdtempSync(path.join(os.tmpdir(), "ow-bin-"));
    writeStub(
      bin,
      "docker",
      `
if [[ "$1" == "info" ]]; then
  if [[ "$2" == "--format" ]]; then echo "/tmp"; else echo "ok"; fi
  exit 0
fi
if [[ "$1" == "compose" && "$2" == "version" ]]; then
  echo "Docker Compose version v2.32.4"
  exit 0
fi
echo "unexpected docker $*" >&2
exit 1
`,
    );
    const result = runSetup(bin);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Compose command: docker compose");
  });

  it("falls back to standalone docker-compose v2", () => {
    const bin = fs.mkdtempSync(path.join(os.tmpdir(), "ow-bin-"));
    writeStub(
      bin,
      "docker",
      `
if [[ "$1" == "info" ]]; then
  if [[ "$2" == "--format" ]]; then echo "/tmp"; else echo "ok"; fi
  exit 0
fi
if [[ "$1" == "compose" ]]; then
  echo "docker: unknown command: docker compose" >&2
  exit 1
fi
exit 1
`,
    );
    writeStub(
      bin,
      "docker-compose",
      `
if [[ "$1" == "version" || "$1" == "--version" ]]; then
  echo "Docker Compose version v2.29.7"
  exit 0
fi
exit 1
`,
    );
    const result = runSetup(bin);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Compose command: docker-compose");
  });

  it("refuses Compose v1", () => {
    const bin = fs.mkdtempSync(path.join(os.tmpdir(), "ow-bin-"));
    writeStub(
      bin,
      "docker",
      `
if [[ "$1" == "info" ]]; then
  if [[ "$2" == "--format" ]]; then echo "/tmp"; else echo "ok"; fi
  exit 0
fi
if [[ "$1" == "compose" ]]; then
  echo "docker: unknown command: docker compose" >&2
  exit 1
fi
exit 1
`,
    );
    writeStub(
      bin,
      "docker-compose",
      `
echo "docker-compose version 1.29.2, build 5becea4c"
exit 0
`,
    );
    const result = runSetup(bin);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/v1|Compose v2/i);
  });

  it("fails clearly when Compose is missing", () => {
    const bin = fs.mkdtempSync(path.join(os.tmpdir(), "ow-bin-"));
    writeStub(
      bin,
      "docker",
      `
if [[ "$1" == "info" ]]; then
  if [[ "$2" == "--format" ]]; then echo "/tmp"; else echo "ok"; fi
  exit 0
fi
if [[ "$1" == "compose" ]]; then
  echo "docker: unknown command: docker compose" >&2
  exit 1
fi
exit 1
`,
    );
    const result = runSetup(bin, { PATH: `${bin}:/usr/bin:/bin` });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/Compose v2 is required/);
    expect(result.stderr).toMatch(/docker-compose-plugin|Docker Desktop|docker-compose/);
  });

  it("fails when the Docker daemon is down", () => {
    const bin = fs.mkdtempSync(path.join(os.tmpdir(), "ow-bin-"));
    writeStub(
      bin,
      "docker",
      `
if [[ "$1" == "info" ]]; then
  echo "Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?" >&2
  exit 1
fi
exit 1
`,
    );
    const result = runSetup(bin);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/daemon is not reachable/);
  });
});
