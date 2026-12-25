import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE } from "./lib/auth";
import { applySecurityHeaders } from "./lib/headers";

const PUBLIC_EXACT = new Set([
  "/login",
  "/setup",
  "/api/health",
  "/api/auth/login",
  "/api/setup",
  "/api/webhooks/agent",
]);

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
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
      return applySecurityHeaders(NextResponse.json({ error: "unauthorized" }, { status: 401 }));
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return applySecurityHeaders(NextResponse.redirect(url));
  }

  if (pathname === "/login" && sessionCookie) {
    return applySecurityHeaders(NextResponse.redirect(new URL("/", request.url)));
  }

  return applySecurityHeaders(NextResponse.next());
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
