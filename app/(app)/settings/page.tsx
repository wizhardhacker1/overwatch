"use client";

import { useEffect, useState } from "react";

export default function SettingsPage() {
  const [data, setData] = useState<any>(null);
  const [message, setMessage] = useState("");

  async function load() {
    const response = await fetch("/api/settings", { credentials: "same-origin" });
    setData(await response.json());
  }

  useEffect(() => {
    load().catch(() => setMessage("Unable to load settings."));
  }, []);

  async function save(body: Record<string, string | boolean>) {
    const response = await fetch("/api/settings", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await response.json();
    if (!response.ok) {
      setMessage(json.error ?? "Save failed");
      return;
    }
    setData(json);
    setMessage("Saved.");
  }

  if (!data) return <p className="muted">Loading settings…</p>;

  return (
    <>
      <h2>Settings</h2>
      <p><a href="/wizard">Open the setup checklist</a> to reconnect GitHub, the AI provider, or optional integrations.</p>
      {message ? <p className="banner">{message}</p> : null}
      <section className="panel">
        <h3>Names</h3>
        <label>
          App name
          <input defaultValue={data.branding.appName} id="appName" />
        </label>
        <label>
          Assistant name
          <input defaultValue={data.branding.assistantName} id="assistantName" />
        </label>
        <button
          className="primary"
          type="button"
          style={{ marginTop: 8 }}
          onClick={() =>
            save({
              appName: (document.getElementById("appName") as HTMLInputElement).value,
              assistantName: (document.getElementById("assistantName") as HTMLInputElement).value,
            })
          }
        >
          Save names
        </button>
      </section>
      <section className="panel">
        <h3>LLM provider</h3>
        <p className="muted">
          Active: {data.llm.provider} / {data.llm.model}. Keys stay on the server and are never shown here.
        </p>
        <p className="muted">Chat {data.chatEnabled ? "enabled" : "disabled"}.</p>
        <label>
          Provider
          <select
            defaultValue={data.llm.provider}
            onChange={(event) => save({ provider: event.target.value })}
          >
            {data.providers.map((provider: any) => (
              <option key={provider.id} value={provider.id} disabled={!provider.configured}>
                {provider.label}
                {provider.configured ? "" : " (key missing)"}
              </option>
            ))}
          </select>
        </label>
        <label>
          Model
          <input
            defaultValue={data.llm.model}
            onBlur={(event) => save({ model: event.target.value })}
          />
        </label>
      </section>
      {data.role === "admin" ? (
        <section className="panel">
          <h3>Require MFA</h3>
          <p className="muted">When on, every user must enroll an authenticator app before a session is issued. Default is off.</p>
          <label className="check-row">
            <input
              type="checkbox"
              checked={Boolean(data.requireMfa)}
              onChange={(event) => save({ requireMfa: event.target.checked })}
            />
            Require authenticator MFA for all users
          </label>
        </section>
      ) : null}
      <section className="panel">
        <h3>Token usage</h3>
        <p>
          Prompt {data.usage.promptTokens} · completion {data.usage.completionTokens} · total {data.usage.totalTokens}
        </p>
        <p className="muted">
          Requests {data.usage.requests} · cache hits {data.usage.cachedHits}
        </p>
      </section>
    </>
  );
}
