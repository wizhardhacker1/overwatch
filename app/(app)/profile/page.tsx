"use client";

import { useEffect, useState } from "react";

export default function ProfilePage() {
  const [data, setData] = useState<any>(null);
  const [githubToken, setGithubToken] = useState("");
  const [llmKey, setLlmKey] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    const response = await fetch("/api/profile", { credentials: "same-origin" });
    setData(await response.json());
  }

  useEffect(() => {
    load().catch(() => setMessage("Could not load profile."));
  }, []);

  async function save(body: Record<string, string>) {
    const response = await fetch("/api/profile", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await response.json();
    setMessage(response.ok ? "Saved." : json.error ?? "Save failed");
    if (response.ok) await load();
  }

  if (!data) return <p className="muted">Loading profile…</p>;
  return (
    <>
      <h2>Profile</h2>
      {message ? <p className="banner">{message}</p> : null}
      <section className="panel">
        <p>
          Signed in as {data.user.username} ({data.user.role})
        </p>
        <p className="muted">
          GitHub token {data.secrets.githubLast4 ? `••••${data.secrets.githubLast4}` : "not set"}
          {data.secrets.githubLogin ? ` · ${data.secrets.githubLogin}` : ""}
        </p>
        <input value={githubToken} onChange={(event) => setGithubToken(event.target.value)} placeholder="New GitHub token" />
        <button className="primary" type="button" style={{ marginTop: 8 }} onClick={() => save({ githubToken })}>
          Save GitHub token
        </button>
      </section>
      <section className="panel">
        <p className="muted">LLM key {data.secrets.llmLast4 ? `••••${data.secrets.llmLast4}` : "not set"}</p>
        <input value={llmKey} onChange={(event) => setLlmKey(event.target.value)} placeholder="New LLM key" />
        <button className="primary" type="button" style={{ marginTop: 8 }} onClick={() => save({ llmKey })}>
          Save LLM key
        </button>
      </section>
      <section className="panel">
        <input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="New password" />
        <button className="primary" type="button" style={{ marginTop: 8 }} onClick={() => save({ newPassword })}>
          Change password
        </button>
      </section>
    </>
  );
}
