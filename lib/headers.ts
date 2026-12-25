import { NextResponse } from "next/server";
import { publicHttpsEnabled, requestIsHttps } from "./public-https";

export const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
};

export const HSTS_HEADER = "max-age=63072000; includeSubDomains; preload";

function headersFor(request?: Request): Record<string, string> {
  const headers = { ...SECURITY_HEADERS };
  if (publicHttpsEnabled() || (request && requestIsHttps(request))) {
    headers["Strict-Transport-Security"] = HSTS_HEADER;
  }
  return headers;
}

export function applySecurityHeaders(response: NextResponse, request?: Request): NextResponse {
  for (const [key, value] of Object.entries(headersFor(request))) {
    response.headers.set(key, value);
  }
  return response;
}

export function jsonWithSecurity(body: unknown, init?: ResponseInit): Response {
  const headers = new Headers(init?.headers);
  headers.set("cache-control", "no-store");
  for (const [key, value] of Object.entries(headersFor())) {
    headers.set(key, value);
  }
  return Response.json(body, { ...init, headers });
}
