import { githubApiBase } from "./env";
import { currentUser } from "./request-context";
import { getGithubTokenForUser } from "./secrets";

export type GithubRateLimit = {
  remaining: number | null;
  limit: number | null;
  resetAt: string | null;
};

let lastRateLimit: GithubRateLimit = { remaining: null, limit: null, resetAt: null };

type CachedResponse = { etag: string; status: number; json: unknown; ok: boolean };

const etags = new Map<string, CachedResponse>();

export function getLastRateLimit(): GithubRateLimit {
  return lastRateLimit;
}

export function clearGithubEtags(userId: string): void {
  for (const key of etags.keys()) {
    if (key.startsWith(`${userId}:`)) etags.delete(key);
  }
}

function rememberRateLimit(response: Response) {
  const remaining = response.headers.get("x-ratelimit-remaining");
  const limit = response.headers.get("x-ratelimit-limit");
  const reset = response.headers.get("x-ratelimit-reset");
  lastRateLimit = {
    remaining: remaining ? Number(remaining) : lastRateLimit.remaining,
    limit: limit ? Number(limit) : lastRateLimit.limit,
    resetAt: reset ? new Date(Number(reset) * 1000).toISOString() : lastRateLimit.resetAt,
  };
}

export async function githubJson(
  pathname: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: boolean; status: number; json: unknown }> {
  const token = getGithubTokenForUser();
  if (!token) throw new Error("GitHub token is not set for this user");
  if (!pathname.startsWith("/")) throw new Error("invalid github path");
  const userId = currentUser()?.id ?? "anon";
  const cacheKey = `${userId}:${pathname}`;
  const prior = etags.get(cacheKey);
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "overwatch-dashboard",
  };
  if (prior?.etag) headers["If-None-Match"] = prior.etag;
  const response = await fetchImpl(`${githubApiBase()}${pathname}`, { headers, cache: "no-store" });
  rememberRateLimit(response);
  if (response.status === 304 && prior) {
    return { ok: prior.ok, status: prior.status, json: prior.json };
  }
  let json: unknown = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }
  const etag = response.headers.get("etag");
  if (etag && response.ok) {
    etags.set(cacheKey, { etag, status: response.status, json, ok: response.ok });
  }
  return { ok: response.ok, status: response.status, json };
}
