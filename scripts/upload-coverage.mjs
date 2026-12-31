import { createHmac, randomBytes } from "node:crypto";
import fs from "node:fs";

function warnAndExit(message) {
  console.warn(message);
  process.exit(0);
}

function argValue(flag) {
  const index = process.argv.indexOf(flag);
  if (index === -1) return "";
  return process.argv[index + 1] ?? "";
}

function readPercent() {
  const explicit = argValue("--percent") || process.argv.find((item, index) => index >= 2 && /^\d+(\.\d+)?$/.test(item));
  if (explicit) return Number(explicit);
  const file =
    argValue("--summary") ||
    process.argv.slice(2).find((item) => item.endsWith(".json")) ||
    "coverage/coverage-summary.json";
  if (!fs.existsSync(file)) return NaN;
  const json = JSON.parse(fs.readFileSync(file, "utf8"));
  const pct = json?.total?.lines?.pct ?? json?.total?.statements?.pct;
  return Number(pct);
}

const url = (process.env.OVERWATCH_URL || "").replace(/\/$/, "");
const user = process.env.OVERWATCH_USER || "";
const botId = process.env.OVERWATCH_BOT_ID || "";
const secret = process.env.OVERWATCH_BOT_SECRET || "";
if (!url || !user || !botId || !secret) {
  warnAndExit("Coverage upload skipped: OVERWATCH_URL, OVERWATCH_USER, OVERWATCH_BOT_ID, and OVERWATCH_BOT_SECRET are required.");
}

const coverage = readPercent();
const repo = argValue("--repo") || process.env.GITHUB_REPOSITORY || "";
if (!Number.isFinite(coverage) || coverage < 0 || coverage > 100 || !repo.includes("/")) {
  console.error("Coverage upload failed: need owner/name repo and a 0-100 coverage percent.");
  process.exit(1);
}

const body = JSON.stringify({
  id: `coverage-${Date.now()}-${randomBytes(4).toString("hex")}`,
  type: "coverage",
  repo,
  coverage,
});
const timestamp = String(Date.now());
const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
const endpoint = `${url}/api/coverage/ingest`;

const response = await fetch(endpoint, {
  method: "POST",
  headers: {
    "content-type": "application/json",
    "x-ow-user": user,
    "x-ow-bot-id": botId,
    "x-ow-timestamp": timestamp,
    "x-ow-signature": signature,
  },
  body,
});
if (!response.ok) {
  console.error(`Coverage upload failed: HTTP ${response.status}`);
  process.exit(1);
}
console.log(`Coverage uploaded for ${repo}: ${coverage}`);
