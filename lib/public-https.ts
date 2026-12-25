export function publicHttpsEnabled(): boolean {
  return process.env.OVERWATCH_PUBLIC === "1";
}

export function publicDomain(): string {
  return (process.env.OVERWATCH_DOMAIN ?? "").trim().toLowerCase();
}

export function firstHeaderValue(value: string | null): string {
  return (value ?? "").split(",")[0]?.trim() ?? "";
}

export function normalizeHost(host: string): string {
  return host.trim().toLowerCase().replace(/:443$/, "");
}

export function fromTrustedProxy(request: Request): boolean {
  return publicHttpsEnabled() && request.headers.get("x-overwatch-proxy") === "caddy";
}

export function requestIsHttps(request: Request): boolean {
  if (fromTrustedProxy(request)) {
    return firstHeaderValue(request.headers.get("x-forwarded-proto")).toLowerCase() === "https";
  }
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

export function publicRequestHost(request: Request): string {
  const forwarded = firstHeaderValue(request.headers.get("x-forwarded-host"));
  const host = forwarded || request.headers.get("host") || "";
  return normalizeHost(host);
}

export function clientIp(request: Request): string {
  if (fromTrustedProxy(request)) {
    const forwarded = firstHeaderValue(request.headers.get("x-forwarded-for"));
    if (forwarded) return forwarded;
  }
  return "local";
}
