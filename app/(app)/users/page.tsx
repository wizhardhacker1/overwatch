"use client";

import { useEffect, useState } from "react";

export default function UsersPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [audit, setAudit] = useState<any[]>([]);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    const response = await fetch("/api/users", { credentials: "same-origin" });
    if (!response.ok) {
      setMessage("Only an admin can manage users.");
      return;
    }
    const data = await response.json();
    setUsers(data.users ?? []);
    setAudit(data.mfaAudit ?? []);
  }

  useEffect(() => {
    load().catch(() => setMessage("Could not load users."));
  }, []);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    const response = await fetch("/api/users", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "create", username, password }),
    });
    setMessage(response.ok ? "User created." : "Could not create user.");
    await load();
  }

  return (
    <>
      <h2>Users</h2>
      {message ? <p className="banner">{message}</p> : null}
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
            </div>
            <div>
              <input
                aria-label={`Daily token budget for ${user.username}`}
                placeholder="Daily token budget"
                defaultValue={user.daily_token_budget ?? ""}
                style={{ width: 160, marginRight: 8 }}
                onBlur={async (event) => {
                  const raw = event.target.value.trim();
                  await fetch("/api/users", {
                    method: "POST",
                    credentials: "same-origin",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({
                      action: "budget",
                      id: user.id,
                      dailyTokenBudget: raw === "" ? null : Number(raw),
                    }),
                  });
                  await load();
                }}
              />
              <button
                className="ghost"
                type="button"
                onClick={async () => {
                  await fetch("/api/users", {
                    method: "POST",
                    credentials: "same-origin",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ action: "disable", id: user.id, disabled: !user.disabled }),
                  });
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
                  const response = await fetch("/api/users", {
                    method: "POST",
                    credentials: "same-origin",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ action: "reset-mfa", id: user.id }),
                  });
                  setMessage(response.ok ? `MFA reset for ${user.username}.` : "Could not reset MFA.");
                  await load();
                }}
              >
                Reset MFA
              </button>
            </div>
          </div>
        ))}
      </div>
      {audit.length ? (
        <div className="panel">
          <h3>MFA audit</h3>
          {audit.map((item) => (
            <p className="muted" key={item.id}>
              {item.created_at} · {item.actor ?? "cli"} {item.action} {item.target ?? item.detail}
            </p>
          ))}
        </div>
      ) : null}
    </>
  );
}
