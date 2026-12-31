import { chromium } from "playwright-core";
import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32Decode(input) {
  const cleaned = input.toUpperCase().replace(/=+$/g, "");
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const char of cleaned) {
    value = (value << 5) | BASE32.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}
function totp(secret, now = Date.now()) {
  const counter = Math.floor(now / 1000 / 30);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac("sha1", base32Decode(secret)).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const bin = ((hmac[offset] & 0x7f) << 24) | (hmac[offset + 1] << 16) | (hmac[offset + 2] << 8) | hmac[offset + 3];
  return String(bin % 1_000_000).padStart(6, "0");
}

async function mouseClick(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error("missing bounding box");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

const base = process.env.OW_BASE || "http://127.0.0.1:3000";
const username = process.env.OVERWATCH_ADMIN_USER || "admin";
const password = process.env.OVERWATCH_ADMIN_PASSWORD || "correct-horse-battery";
const chrome = process.env.CHROME_PATH || "/usr/bin/google-chrome";

if (process.env.OW_RESET_MFA === "1") {
  execFileSync("docker", ["compose", "-p", process.env.OW_COMPOSE_PROJECT || "ow-local", "exec", "-T", "overwatch", "/usr/bin/node", "scripts/reset-mfa.mjs", username], {
    stdio: "inherit",
  });
}

const browser = await chromium.launch({
  executablePath: chrome,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const context = await browser.newContext({ ignoreHTTPSErrors: base.startsWith("https:") });
const page = await context.newPage();
const failures = [];
page.on("pageerror", (err) => failures.push(String(err)));

try {
  await page.goto(`${base}/login`, { waitUntil: "networkidle" });
  await page.locator('input[autocomplete="username"]').fill(username);
  await page.locator('input[autocomplete="current-password"]').fill(password);
  await mouseClick(page, page.getByRole("button", { name: "Enter" }));
  await page.waitForTimeout(1000);
  if (await page.getByLabel("Authenticator or recovery code").isVisible().catch(() => false)) {
    throw new Error("admin MFA is already enabled; reset MFA before the UI test");
  }
  await page.waitForURL((url) => !url.pathname.endsWith("/login"), { timeout: 15000 });

  await page.goto(`${base}/profile`, { waitUntil: "networkidle" });
  const enable = page.getByRole("button", { name: "Enable authenticator" });
  if (await enable.isVisible().catch(() => false)) {
    await mouseClick(page, enable);
  }
  await page.waitForSelector("p.secret", { timeout: 10000 });
  const secret = (await page.locator("p.secret").innerText()).trim();

  await page.locator('input[name="code"]').fill("000000");
  await mouseClick(page, page.getByRole("button", { name: "Confirm and enable" }));
  await page.getByText(/invalid_code|not accepted|MFA/i).first().waitFor({ timeout: 5000 });
  if (await page.getByText("Recovery codes are shown once").isVisible().catch(() => false)) {
    throw new Error("wrong code unexpectedly enabled MFA");
  }

  await page.locator('input[name="code"]').fill(totp(secret));
  await mouseClick(page, page.getByRole("button", { name: "Confirm and enable" }));
  await page.getByText("Recovery codes are shown once").waitFor({ timeout: 10000 });
  const recovery = (await page.locator("ul.secret li").first().innerText()).trim();

  await mouseClick(page, page.getByRole("button", { name: "Sign out" }));
  await page.waitForURL((url) => url.pathname.endsWith("/login"));
  await page.locator('input[autocomplete="username"]').fill(username);
  await page.locator('input[autocomplete="current-password"]').fill(password);
  await mouseClick(page, page.getByRole("button", { name: "Enter" }));
  await page.getByLabel("Authenticator or recovery code").waitFor({ timeout: 10000 });
  await page.getByLabel("Authenticator or recovery code").fill(totp(secret, Date.now() + 30_000));
  await mouseClick(page, page.getByRole("button", { name: "Verify" }));
  await page.waitForURL((url) => !url.pathname.endsWith("/login"), { timeout: 15000 });

  await page.goto(`${base}/users`, { waitUntil: "networkidle" });
  const newUser = `ui${Date.now().toString().slice(-6)}`;
  await page.getByPlaceholder("Username").fill(newUser);
  await page.getByPlaceholder("Temporary password").fill("temporary-pass");
  await mouseClick(page, page.getByRole("button", { name: "Create user" }));
  const row = page.locator(".row", { hasText: newUser });
  await row.waitFor({ timeout: 10000 });
  await mouseClick(page, row.getByRole("button", { name: "Reset password" }));
  await page.getByText("Temporary password:").waitFor({ timeout: 10000 });
  await mouseClick(page, row.getByRole("button", { name: "Delete" }));
  await page.getByPlaceholder(`Type ${newUser} to confirm delete`).fill(newUser);
  await mouseClick(page, page.getByRole("button", { name: "Confirm delete" }));
  await page.getByText(`Deleted ${newUser}.`).waitFor({ timeout: 10000 });

  if (failures.length) throw new Error(failures.join("\n"));
  console.log(JSON.stringify({ ok: true, base, recoverySample: recovery.slice(0, 4) + "…" }));
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
