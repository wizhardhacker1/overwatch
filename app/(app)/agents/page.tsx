"use client";

import { useEffect, useState } from "react";
import { statusDot } from "@/components/useDashboard";

type BotCard = {
  id: string;
  name: string;
  role: string;
  status: string;
  secretRevoked: boolean;
  hasSecret: boolean;
  live: { status: string; current_task: string | null; last_seen: string } | null;
  events: Array<{ id: string; title: string; created_at: string }>;
};

export default function AgentsPage() {
  const [bots, setBots] = useState<BotCard[]>([]);
  const [name, setName] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function load() {
    const response = await fetch("/api/bots", { credentials: "same-origin" });
    const data = await response.json();
    setBots(data.bots ?? []);
  }

  useEffect(() => {
    load().catch(() => setError("Unable to load bots."));
  }, []);

  async function act(body: Record<string, unknown>) {
    setError("");
    const response = await fetch("/api/bots", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) {
      setError(data.error ?? "Request failed");
      return;
    }
    if (data.secret) setSecret(data.secret);
    await load();
  }

  return (
    <>
      <h2>Agents</h2>
      <p className="muted">Cards come from the bot registry. Adding a bot does not require a redeploy.</p>
      {error ? <p className="banner">{error}</p> : null}
      {secret ? (
        <p className="secret">
          New webhook secret (shown once): {secret}
        </p>
      ) : null}
      <form
        className="panel"
        onSubmit={(event) => {
          event.preventDefault();
          act({ action: "add", name });
          setName("");
        }}
      >
        <h3>Add bot</h3>
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Bot name" />
        <button className="primary" type="submit" style={{ marginTop: 8 }}>
          Create card
        </button>
      </form>
      <div className="repo-grid">
        {bots.map((bot) => (
          <article className="panel" key={bot.id}>
            <div>
              <span className={`dot ${statusDot(bot.live?.status ?? bot.status)}`} />
              {bot.name}
            </div>
            <div className="muted">{bot.role || "Registered bot"}</div>
            <div className="dim" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              Bot ID: <span className="mono">{bot.id}</span>
              <button
                className="ghost"
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(bot.id);
                    setError("");
                  } catch {
                    setError("Could not copy bot ID.");
                  }
                }}
              >
                Copy bot ID
              </button>
            </div>
            <div className="dim">Status: {bot.status}</div>
            <div className="dim">Last seen: {bot.live?.last_seen ?? "never"}</div>
            <div className="dim">Task: {bot.live?.current_task ?? "none"}</div>
            <div className="dim">Secret: {bot.secretRevoked ? "revoked" : bot.hasSecret ? "set" : "shared/env"}</div>
            {(bot.events ?? []).slice(0, 3).map((event) => (
              <div key={event.id} className="dim">
                {event.title}
              </div>
            ))}
            <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
              {bot.status === "pending" ? (
                <button className="ghost" type="button" onClick={() => act({ action: "approve", id: bot.id })}>
                  Approve
                </button>
              ) : null}
              <button className="ghost" type="button" onClick={() => act({ action: "rotate", id: bot.id })}>
                Rotate secret
              </button>
              <button className="ghost" type="button" onClick={() => act({ action: "revoke", id: bot.id })}>
                Revoke
              </button>
              <button className="ghost" type="button" onClick={() => act({ action: "remove", id: bot.id })}>
                Remove
              </button>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
