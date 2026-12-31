import { requireAdmin, requireUser, withSessionUser } from "./auth";
import { assertSameOrigin } from "./csrf";
import type { SessionUser } from "./request-context";

function passwordChangeBlock(session: SessionUser): Response | null {
  if (!session.mustChangePassword) return null;
  return Response.json({ error: "password_change_required" }, { status: 403, headers: { "cache-control": "no-store" } });
}

export async function guardRead(request: Request): Promise<Response | SessionUser> {
  const session = await requireUser(request);
  if (session instanceof Response) return session;
  return passwordChangeBlock(session) ?? session;
}

export async function guardMutation(request: Request): Promise<Response | SessionUser> {
  const session = await requireUser(request);
  if (session instanceof Response) return session;
  const blocked = passwordChangeBlock(session);
  if (blocked) return blocked;
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;
  return session;
}

export async function guardPasswordChange(request: Request): Promise<Response | SessionUser> {
  const session = await requireUser(request);
  if (session instanceof Response) return session;
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;
  return session;
}

export async function guardAdmin(request: Request): Promise<Response | SessionUser> {
  const session = await requireAdmin(request);
  if (session instanceof Response) return session;
  const blocked = passwordChangeBlock(session);
  if (blocked) return blocked;
  const csrf = request.method === "GET" ? null : assertSameOrigin(request);
  if (csrf) return csrf;
  return session;
}

export async function withAuth<T>(request: Request, mutate: boolean, fn: (user: SessionUser) => Promise<T> | T): Promise<T | Response> {
  const session = mutate ? await guardMutation(request) : await guardRead(request);
  if (session instanceof Response) return session;
  return withSessionUser(session, () => fn(session));
}
