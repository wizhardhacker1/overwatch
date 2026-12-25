import { requireAdmin, requireUser, withSessionUser } from "./auth";
import { assertSameOrigin } from "./csrf";
import type { SessionUser } from "./request-context";

export async function guardRead(request: Request): Promise<Response | SessionUser> {
  return requireUser(request);
}

export async function guardMutation(request: Request): Promise<Response | SessionUser> {
  const session = await requireUser(request);
  if (session instanceof Response) return session;
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;
  return session;
}

export async function guardAdmin(request: Request): Promise<Response | SessionUser> {
  const session = await requireAdmin(request);
  if (session instanceof Response) return session;
  const csrf = request.method === "GET" ? null : assertSameOrigin(request);
  if (csrf) return csrf;
  return session;
}

export async function withAuth<T>(request: Request, mutate: boolean, fn: (user: SessionUser) => Promise<T> | T): Promise<T | Response> {
  const session = mutate ? await guardMutation(request) : await guardRead(request);
  if (session instanceof Response) return session;
  return withSessionUser(session, () => fn(session));
}
