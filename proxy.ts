import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE } from "./lib/auth";
import { applySecurityHeaders } from "./lib/headers";
import { publicDomain, publicHttpsEnabled, publicRequestHost } from "./lib/public-https";
import { lookupSession } from "./lib/users";

const PUBLIC_EXACT = new Set([
  "/login",
  "/setup",
  "/api/health",
  "/api/auth/login",
  "/api/auth/mfa",
  "/api/mfa",
  "/api/setup",
  "/api/webhooks/agent",
  "/api/coverage/ingest",
]);

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (publicHttpsEnabled()) {
    const domain = publicDomain();
    if (domain && publicRequestHost(request) !== domain && pathname !== "/api/health") {
      return applySecurityHeaders(NextResponse.json({ error: "unknown_host" }, { status: 421 }), request);
    }
  }
  const isPublic =
    PUBLIC_EXACT.has(pathname) ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/fonts/") ||
    pathname === "/favicon.ico" ||
    pathname === "/logo.svg" ||
    pathname === "/icon.svg" ||
    pathname === "/api/branding";

  const sessionCookie = request.cookies.get(SESSION_COOKIE)?.value;

  if (!isPublic && !sessionCookie) {
    if (pathname.startsWith("/api/")) {
      return applySecurityHeaders(NextResponse.json({ error: "unauthorized" }, { status: 401 }), request);
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return applySecurityHeaders(NextResponse.redirect(url), request);
  }

  if (pathname === "/login" && sessionCookie) {
    return applySecurityHeaders(NextResponse.redirect(new URL("/", request.url)), request);
  }

  if (sessionCookie) {
    const session = lookupSession(sessionCookie);
    if (session?.mustChangePassword) {
      const allowed =
        pathname === "/change-password" ||
        pathname === "/api/auth/password" ||
        pathname === "/api/auth/logout" ||
        pathname === "/api/branding";
      if (!allowed) {
        if (pathname.startsWith("/api/")) {
          return applySecurityHeaders(NextResponse.json({ error: "password_change_required" }, { status: 403 }), request);
        }
        const url = request.nextUrl.clone();
        url.pathname = "/change-password";
        return applySecurityHeaders(NextResponse.redirect(url), request);
      }
    }
  }

  return applySecurityHeaders(NextResponse.next(), request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
