import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const BLOCKED_HOSTS = new Set(["localhost", "metadata.google.internal", "metadata"]);

export function isPrivateIp(ip: string): boolean {
  const value = ip.toLowerCase();
  if (value === "127.0.0.1" || value === "::1" || value === "0.0.0.0") return true;
  if (value.startsWith("10.") || value.startsWith("192.168.") || value.startsWith("169.254.") || value.startsWith("127.")) return true;
  const parts = value.split(".").map(Number);
  if (parts.length === 4 && parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  if (value.startsWith("fc") || value.startsWith("fd") || value.startsWith("fe80")) return true;
  return false;
}

export function assertHttpsUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("invalid_url");
  }
  if (url.protocol !== "https:") throw new Error("https_required");
  if (url.username || url.password) throw new Error("credentials_in_url");
  return url;
}

export function assertJiraBaseUrl(raw: string, allowSelfHosted = false): string {
  const url = assertHttpsUrl(raw);
  const host = url.hostname.toLowerCase();
  if (host.endsWith(".atlassian.net") || host === "atlassian.net") return url.origin;
  if (allowSelfHosted && !isIP(host) && !BLOCKED_HOSTS.has(host)) return url.origin;
  throw new Error("jira_host_not_allowed");
}

export function assertBitbucketBaseUrl(raw = "https://api.bitbucket.org"): string {
  const url = assertHttpsUrl(raw);
  if (url.hostname.toLowerCase() !== "api.bitbucket.org") throw new Error("bitbucket_host_not_allowed");
  return "https://api.bitbucket.org";
}

export async function assertPublicProbeUrl(raw: string): Promise<URL> {
  const url = assertHttpsUrl(raw);
  const host = url.hostname.toLowerCase();
  if (BLOCKED_HOSTS.has(host) || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("blocked_host");
  }
  if (isIP(host)) {
    if (isPrivateIp(host)) throw new Error("blocked_ip");
    return url;
  }
  const records = await lookup(host, { all: true });
  if (!records.length) throw new Error("dns_failed");
  for (const record of records) {
    if (isPrivateIp(record.address)) throw new Error("dns_rebinding_blocked");
  }
  return url;
}
