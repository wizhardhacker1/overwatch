import { adminBootstrapPassword, adminBootstrapUser, optionalEnv } from "./env";
import { checkPassword, getUserByUsername, setUserPassword } from "./users";

export async function resetAdminPassword(password = adminBootstrapPassword()): Promise<{ username: string }> {
  const username = (adminBootstrapUser() ?? "admin").toLowerCase();
  if (!password || password.length < 12) throw new Error("admin_password_required");
  const user = getUserByUsername(username);
  if (!user || user.role !== "admin") throw new Error("admin_missing");
  await setUserPassword(user.id, password);
  return { username };
}

export async function syncAdminPasswordIfRequested(): Promise<boolean> {
  if (optionalEnv("OVERWATCH_ADMIN_SYNC") !== "1") return false;
  const password = adminBootstrapPassword();
  const username = (adminBootstrapUser() ?? "admin").toLowerCase();
  if (!password) return false;
  const user = getUserByUsername(username);
  if (!user || user.role !== "admin") return false;
  if (await checkPassword(user, password)) return false;
  await setUserPassword(user.id, password);
  return true;
}
