import { afterEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sessionCookieOptions } from "../lib/auth";
import { assertSameOrigin } from "../lib/csrf";
import { normalizeHost } from "../lib/public-https";
import { applySecurityHeaders, HSTS_HEADER } from "../lib/headers";
import { NextResponse } from "next/server";
import { proxy } from "../proxy";
import { NextRequest } from "next/server";

const script = path.join(process.cwd(), "overwatch-setup.sh");

afterEach(() => {
  delete process.env.OVERWATCH_PUBLIC;
  delete process.env.OVERWATCH_DOMAIN;
});

function enablePublic() {
  process.env.OVERWATCH_PUBLIC = "1";
  process.env.OVERWATCH_DOMAIN = "ops.example.com";
}

describe("public https security", () => {
  it("sets Secure cookies when public HTTPS is enabled", () => {
    enablePublic();
    expect(sessionCookieOptions()).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "strict",
    });
  });

  it("accepts CSRF only from the Caddy hop and public host", () => {
    enablePublic();
    const ok = assertSameOrigin(
      new Request("http://overwatch:3000/api/auth/login", {
        method: "POST",
        headers: {
          origin: "https://ops.example.com",
          host: "ops.example.com",
          "x-forwarded-host": "ops.example.com",
          "x-forwarded-proto": "https",
          "x-overwatch-proxy": "caddy",
        },
      }),
    );
    expect(ok).toBeNull();

    const spoofed = assertSameOrigin(
      new Request("http://overwatch:3000/api/auth/login", {
        method: "POST",
        headers: {
          origin: "https://ops.example.com",
          host: "ops.example.com",
          "x-forwarded-host": "ops.example.com",
          "x-forwarded-proto": "https",
          "sec-fetch-site": "same-origin",
        },
      }),
    );
    expect(spoofed?.status).toBe(403);

    const wrongHost = assertSameOrigin(
      new Request("http://overwatch:3000/api/auth/login", {
        method: "POST",
        headers: {
          origin: "https://evil.example",
          host: "evil.example",
          "x-forwarded-host": "evil.example",
          "x-forwarded-proto": "https",
          "x-overwatch-proxy": "caddy",
        },
      }),
    );
    expect(wrongHost?.status).toBe(403);
  });

  it("adds HSTS on public HTTPS responses", async () => {
    enablePublic();
    const response = applySecurityHeaders(NextResponse.next(), new Request("https://ops.example.com/login"));
    expect(response.headers.get("strict-transport-security")).toBe(HSTS_HEADER);

    const blocked = await proxy(
      new NextRequest("https://evil.example/login", {
        headers: { host: "evil.example", "x-forwarded-host": "evil.example" },
      }),
    );
    expect(blocked.status).toBe(421);
  });

  it("accepts the public host when HTTPS is published on a non-default port", async () => {
    enablePublic();
    process.env.OVERWATCH_DOMAIN = "localhost";
    expect(normalizeHost("localhost:18443")).toBe("localhost");
    expect(normalizeHost("localhost:443")).toBe("localhost");
    const allowed = await proxy(
      new NextRequest("https://localhost:18443/login", {
        headers: {
          host: "localhost:18443",
          "x-forwarded-host": "localhost:18443",
          "x-forwarded-proto": "https",
          "x-overwatch-proxy": "caddy",
        },
      }),
    );
    expect(allowed.status).not.toBe(421);
  });
});

describe("public https setup", () => {
  it("writes domain and allowlist without rotating secrets", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ow-public-"));
    const envFile = path.join(dir, ".env");
    execFileSync("bash", [script], {
      env: { ...process.env, OVERWATCH_ENV_FILE: envFile, OVERWATCH_SETUP_SKIP_COMPOSE: "1", OVERWATCH_SETUP_NONINTERACTIVE: "1" },
    });
    const before = fs.readFileSync(envFile, "utf8");
    const key = before.split("\n").find((line) => line.startsWith("OVERWATCH_ENCRYPTION_KEY="));
    execFileSync("bash", [script, "--public", "--domain=ops.example.com", "--allowlist=203.0.113.10/32,198.51.100.0/24"], {
      env: { ...process.env, OVERWATCH_ENV_FILE: envFile, OVERWATCH_SETUP_SKIP_COMPOSE: "1", OVERWATCH_SETUP_NONINTERACTIVE: "1" },
    });
    const after = fs.readFileSync(envFile, "utf8");
    expect(after.split("\n").find((line) => line.startsWith("OVERWATCH_ENCRYPTION_KEY="))).toBe(key);
    expect(after).toContain("OVERWATCH_PUBLIC=1");
    expect(after).toContain("OVERWATCH_DOMAIN=ops.example.com");
    expect(after).toContain("OVERWATCH_ALLOWLIST=203.0.113.10/32, 198.51.100.0/24");
    const caddyfile = fs.readFileSync(path.join(dir, "caddy", "Caddyfile"), "utf8");
    expect(caddyfile).toContain("ops.example.com");
    expect(caddyfile).toContain("remote_ip 203.0.113.10/32 198.51.100.0/24");
    expect(caddyfile).toContain("X-Overwatch-Proxy caddy");
    expect(caddyfile).not.toContain("tls internal");
  });

  it("defaults a blank domain to the detected external IP sslip.io name", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ow-public-"));
    const envFile = path.join(dir, ".env");
    execFileSync("bash", [script, "--public"], {
      env: {
        ...process.env,
        OVERWATCH_ENV_FILE: envFile,
        OVERWATCH_SETUP_SKIP_COMPOSE: "1",
        OVERWATCH_SETUP_NONINTERACTIVE: "1",
        OVERWATCH_EXTERNAL_IP: "203.0.113.44",
      },
    });
    const env = fs.readFileSync(envFile, "utf8");
    expect(env).toContain("OVERWATCH_DOMAIN=203.0.113.44.sslip.io");
  });

  it("keeps public-mode port 3000 unpublished and gives the app an egress network", () => {
    const compose = fs.readFileSync(path.join(process.cwd(), "docker-compose.public.yml"), "utf8");
    expect(compose).toContain("ports: !override []");
    expect(compose).toContain("${CADDY_HTTP_PORT:-80}:8080");
    expect(compose).toContain("${CADDY_HTTPS_PORT:-443}:8443");
    expect(compose).toMatch(/backend:\n\s+internal: true/);
    expect(compose).toMatch(/overwatch:[\s\S]*networks:\n\s+- backend\n\s+- egress/);
    expect(compose).toMatch(/caddy:[\s\S]*networks:\n\s+- frontend\n\s+- backend/);
  });

  it("rejects Caddyfile injection in the allowlist", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ow-public-"));
    const envFile = path.join(dir, ".env");
    expect(() =>
      execFileSync("bash", [script, "--public", "--domain=ops.example.com", "--allowlist=1.2.3.4/32; abort"], {
        env: { ...process.env, OVERWATCH_ENV_FILE: envFile, OVERWATCH_SETUP_SKIP_COMPOSE: "1", OVERWATCH_SETUP_NONINTERACTIVE: "1" },
      }),
    ).toThrow();
  });
});
