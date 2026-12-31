import { guardAdmin } from "@/lib/guard";
import { withSessionUser } from "@/lib/auth";
import { setUserDailyTokenBudget } from "@/lib/store";
import { adminResetMfa, listMfaAudit } from "@/lib/mfa";
import {
  auditAdmin,
  createUser,
  deleteUserAccount,
  generateTemporaryPassword,
  getUserById,
  listAdminAudit,
  listUsers,
  setUserDisabled,
  setUserPassword,
} from "@/lib/users";

export async function GET(request: Request) {
  const gate = await guardAdmin(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, () =>
    Response.json(
      { users: listUsers(), mfaAudit: listMfaAudit(), adminAudit: listAdminAudit() },
      { headers: { "cache-control": "no-store" } },
    ),
  );
}

export async function POST(request: Request) {
  const gate = await guardAdmin(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, async () => {
    const body = (await request.json().catch(() => null)) as {
      action?: string;
      username?: string;
      password?: string;
      id?: string;
      disabled?: boolean;
      dailyTokenBudget?: number | null;
      confirmUsername?: string;
      generate?: boolean;
    } | null;
    try {
      if (body?.action === "create") {
        const user = await createUser({
          username: body.username ?? "",
          password: body.password ?? "",
          role: "user",
          mustChangePassword: true,
        });
        auditAdmin(gate.id, user.id, "user_create", user.username);
        return Response.json({ user: { id: user.id, username: user.username, role: user.role } });
      }
      if (body?.action === "disable" && body.id) {
        setUserDisabled(body.id, body.disabled !== false);
        return Response.json({ ok: true });
      }
      if (body?.action === "reset-mfa" && body.id) {
        adminResetMfa(gate.id, body.id);
        return Response.json({ ok: true });
      }
      if (body?.action === "delete" && body.id) {
        deleteUserAccount(gate.id, body.id, body.confirmUsername ?? "");
        return Response.json({ ok: true });
      }
      if (body?.action === "reset-password" && body.id) {
        const target = getUserById(body.id);
        if (!target) return Response.json({ error: "user_missing" }, { status: 404 });
        const generated = body.generate === true || !body.password;
        const password = generated ? generateTemporaryPassword() : body.password ?? "";
        await setUserPassword(target.id, password, true);
        auditAdmin(gate.id, target.id, "password_reset", target.username);
        return Response.json({ ok: true, temporaryPassword: generated ? password : undefined });
      }
      if (body?.action === "budget" && body.id) {
        const raw = body.dailyTokenBudget;
        const budget = raw == null || raw === ("" as unknown) ? null : Number(raw);
        if (budget != null && (!Number.isInteger(budget) || budget < 0 || budget > 10_000_000)) {
          return Response.json({ error: "invalid_budget" }, { status: 400 });
        }
        setUserDailyTokenBudget(body.id, budget);
        return Response.json({ ok: true, dailyTokenBudget: budget });
      }
      return Response.json({ error: "unknown_action" }, { status: 400 });
    } catch (error) {
      const message = error instanceof Error ? error.message : "invalid_user";
      return Response.json({ error: message }, { status: 400 });
    }
  });
}
