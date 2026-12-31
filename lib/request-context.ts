import { AsyncLocalStorage } from "node:async_hooks";

export type SessionUser = {
  id: string;
  username: string;
  role: "admin" | "user";
  mustChangePassword?: boolean;
};

const storage = new AsyncLocalStorage<SessionUser>();

export function runWithUser<T>(user: SessionUser, fn: () => T): T {
  return storage.run(user, fn);
}

export function currentUser(): SessionUser | undefined {
  return storage.getStore();
}

export function requireUserId(): string {
  const user = currentUser();
  if (!user) throw new Error("no_user_context");
  return user.id;
}
