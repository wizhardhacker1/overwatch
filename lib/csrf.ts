import {
  fromTrustedProxy,
  publicDomain,
  publicHttpsEnabled,
  publicRequestHost,
  requestIsHttps,
} from "./public-https";

function csrfRejected(): Response {
  return Response.json({ error: "csrf_rejected" }, { status: 403 });
}

function publicOriginOk(request: Request): boolean {
  if (!fromTrustedProxy(request)) return false;
  const domain = publicDomain();
  if (!domain) return false;
  if (publicRequestHost(request) !== domain) return false;
  return requestIsHttps(request);
}

export function assertSameOrigin(request: Request): Response | null {
  if (publicHttpsEnabled() && !publicOriginOk(request)) {
    return csrfRejected();
  }

  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite) {
    if (fetchSite === "same-origin" || fetchSite === "none") return null;
    return csrfRejected();
  }

  const origin = request.headers.get("origin");
  if (!origin || origin === "null") {
    return csrfRejected();
  }

  try {
    const originUrl = new URL(origin);
    if (publicHttpsEnabled()) {
      const expected = `https://${publicDomain()}`;
      if (originUrl.origin === expected) return null;
      return csrfRejected();
    }
    const requestUrl = new URL(request.url);
    if (originUrl.host === requestUrl.host) return null;
  } catch {
    return csrfRejected();
  }

  return csrfRejected();
}
