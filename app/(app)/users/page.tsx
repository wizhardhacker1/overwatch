"use client";

import { useEffect, useState } from "react";

export default function UsersPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [audit, setAudit] = useState<any[]>([]);
  const [adminAudit, setAdminAudit] = useState<any[]>([]);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [tempPassword, setTempPassword] = useState("");
  const [deleteId, setDeleteId] = useState("");
  const [confirmUsername, setConfirmUsername] = useState("");

  async function load() {
    const response = await fetch("/api/users", { credentials: "same-origin" });
    if (!response.ok) {
      setMessage("Only an admin can manage users.");
      return;
    }
    const data = await response.json();
    setUsers(data.users ?? []);
    setAudit(data.mfaAudit ?? []);
    setAdminAudit(data.adminAudit ?? []);
  }

  useEffect(() => {
    load().catch(() => setMessage("Could not load users."));
  }, []);

  async function post(body: Record<string, unknown>) {
    const response = await fetch("/api/users", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await response.json().catch(() => ({}));
    return { response, json };
  }

  async function create(event: React.FormEvent) {
    event.preventDefault();
    const { response } = await post({ action: "create", username, password });
    setMessage(response.ok ? "User created. They must change the temporary password at next login." : "Could not create user.");
    await load();
  }

  return (
    <>
      <h2>Users</h2>
      {message ? <p className="banner">{message}</p> : null}
      {tempPassword ? <p className="secret">Temporary password: {tempPassword}</p> : null}
      <form className="panel" onSubmit={create}>
        <input value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Username" />
        <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Temporary password" />
        <button className="primary" type="submit" style={{ marginTop: 8 }}>
          Create user
        </button>
      </form>
      <div className="panel">
        {users.map((user) => (
          <div className="row" key={user.id}>
            <div>
              {user.username} · {user.role}
              {user.daily_token_budget != null ? ` · budget ${user.daily_token_budget}/day` : ""}
              {user.totp_enabled ? " · MFA on" : " · MFA off"}
              {user.must_change_password ? " · must change password" : ""}
            </div>
            <div>
              <input
                aria-label={`Daily token budget for ${user.username}`}
                placeholder="Daily token budget"
                defaultValue={user.daily_token_budget ?? ""}
                style={{ width: 160, marginRight: 8 }}
                onBlur={async (event) => {
                  const raw = event.target.value.trim();
                  await post({
                    action: "budget",
                    id: user.id,
                    dailyTokenBudget: raw === "" ? null : Number(raw),
                  });
                  await load();
                }}
              />
              <button
                className="ghost"
                type="button"
                onClick={async () => {
                  await post({ action: "disable", id: user.id, disabled: !user.disabled });
                  await load();
                }}
              >
                {user.disabled ? "Enable" : "Disable"}
              </button>
              <button
                className="ghost"
                type="button"
                style={{ marginLeft: 8 }}
                onClick={async () => {
                  const { response } = await post({ action: "reset-mfa", id: user.id });
                  setMessage(response.ok ? `MFA reset for ${user.username}.` : "Could not reset MFA.");
                  await load();
                }}
              >
                Reset MFA
              </button>
              <button
                className="ghost"
                type="button"
                style={{ marginLeft: 8 }}
                onClick={async () => {
                  const { response, json } = await post({ action: "reset-password", id: user.id, generate: true });
                  if (!response.ok) {
                    setMessage(json.error ?? "Could not reset password.");
                    return;
                  }
                  setTempPassword(json.temporaryPassword ?? "");
                  setMessage(`Password reset for ${user.username}. Copy the temporary password now.`);
                  await load();
                }}
              >
                Reset password
              </button>
              <button
                className="ghost"
                type="button"
                style={{ marginLeft: 8 }}
                onClick={() => {
                  setDeleteId(user.id);
                  setConfirmUsername("");
                }}
              >
                Delete
              </button>
            </div>
            {deleteId === user.id ? (
              <form
                style={{ width: "100%", marginTop: 8 }}
                onSubmit={async (event) => {
                  event.preventDefault();
                  const typed = String(new FormData(event.currentTarget).get("confirmUsername") ?? confirmUsername);
                  const { response, json } = await post({
                    action: "delete",
                    id: user.id,
                    confirmUsername: typed,
                  });
                  setMessage(response.ok ? `Deleted ${user.username}.` : json.error ?? "Could not delete user.");
                  if (response.ok) {
                    setDeleteId("");
                    setConfirmUsername("");
                  }
                  await load();
                }}
              >
                <input
                  name="confirmUsername"
                  value={confirmUsername}
                  onChange={(event) => setConfirmUsername(event.target.value)}
                  placeholder={`Type ${user.username} to confirm delete`}
                />
                <button className="primary" type="submit" style={{ marginTop: 8 }}>
                  Confirm delete
                </button>
              </form>
            ) : null}
          </div>
        ))}
      </div>
      {audit.length || adminAudit.length ? (
        <div className="panel">
          <h3>Admin audit</h3>
          {[...adminAudit, ...audit].map((item) => (
            <p className="muted" key={item.id}>
              {item.created_at} · {item.actor ?? "cli"} {item.action} {item.target ?? item.detail}
            </p>
          ))}
        </div>
      ) : null}
    </>
  );
}
