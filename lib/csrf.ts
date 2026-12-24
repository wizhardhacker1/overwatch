export function assertSameOrigin(request: Request): Response | null {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite) {
    if (fetchSite === "same-origin" || fetchSite === "none") return null;
    return Response.json({ error: "csrf_rejected" }, { status: 403 });
  }

  const origin = request.headers.get("origin");
  if (!origin || origin === "null") {
    return Response.json({ error: "csrf_rejected" }, { status: 403 });
  }

  try {
    const originUrl = new URL(origin);
    const requestUrl = new URL(request.url);
    if (originUrl.host === requestUrl.host) return null;
  } catch {
    return Response.json({ error: "csrf_rejected" }, { status: 403 });
  }

  return Response.json({ error: "csrf_rejected" }, { status: 403 });
}
