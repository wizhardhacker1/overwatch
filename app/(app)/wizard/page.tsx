"use client";

import { useEffect, useState } from "react";

export default function WizardPage() {
  const [state, setState] = useState<any>(null);
  const [token, setToken] = useState("");
  const [provider, setProvider] = useState("xai");
  const [key, setKey] = useState("");
  const [botName, setBotName] = useState("");
  const [bbUser, setBbUser] = useState("");
  const [bbToken, setBbToken] = useState("");
  const [jiraEmail, setJiraEmail] = useState("");
  const [jiraToken, setJiraToken] = useState("");
  const [jiraBase, setJiraBase] = useState("https://your-site.atlassian.net");
  const [message, setMessage] = useState("");
  const [secret, setSecret] = useState("");

  async function load() {
    const response = await fetch("/api/wizard", { credentials: "same-origin" });
    setState(await response.json());
  }

  useEffect(() => {
    load().catch(() => setMessage("Could not load the setup wizard."));
  }, []);

  async function post(body: Record<string, unknown>) {
    setMessage("");
    const response = await fetch("/api/wizard", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) {
      setMessage(data.error ?? "That step failed.");
      return data;
    }
    if (data.secret) setSecret(data.secret);
    await load();
    return data;
  }

  if (!state) return <p className="muted">Loading wizard…</p>;

  return (
    <>
      <h2>Setup wizard</h2>
      <p className="muted">Connect your own GitHub token and AI key. Secrets stay on the server.</p>
      {message ? <p className="banner">{message}</p> : null}
      <section className="panel">
        <h3>1. Confirm your account</h3>
        <p>You are signed in. Continue to connect GitHub.</p>
        <button className="primary" type="button" onClick={() => post({ action: "step", step: 2 })}>
          Continue
        </button>
      </section>
      <section className="panel">
        <h3>2. Connect GitHub</h3>
        <p>
          Create a fine-grained token with read-only Contents, Metadata, Pull requests, Actions, and Dependabot alerts.
        </p>
        <p>
          <a href={state.githubTokenUrl} target="_blank" rel="noreferrer">
            Open GitHub token page
          </a>
        </p>
        <input value={token} onChange={(event) => setToken(event.target.value)} placeholder="Paste GitHub token" />
        <button className="primary" type="button" style={{ marginTop: 8 }} onClick={() => post({ action: "github", token })}>
          Test Connection
        </button>
        {state.secrets?.githubLogin ? <p className="muted">Connected as {state.secrets.githubLogin}</p> : null}
      </section>
      <section className="panel">
        <h3>2b. Optional Bitbucket and Jira</h3>
        <input value={bbUser} onChange={(event) => setBbUser(event.target.value)} placeholder="Bitbucket username" />
        <input value={bbToken} onChange={(event) => setBbToken(event.target.value)} placeholder="Bitbucket app password or token" />
        <button className="ghost" type="button" onClick={() => post({ action: "bitbucket", user: bbUser, token: bbToken })}>
          Test Bitbucket
        </button>
        <input value={jiraBase} onChange={(event) => setJiraBase(event.target.value)} placeholder="https://your-site.atlassian.net" />
        <input value={jiraEmail} onChange={(event) => setJiraEmail(event.target.value)} placeholder="Jira email" />
        <input value={jiraToken} onChange={(event) => setJiraToken(event.target.value)} placeholder="Jira API token" />
        <button className="ghost" type="button" onClick={() => post({ action: "jira", email: jiraEmail, token: jiraToken, base: jiraBase })}>
          Test Jira
        </button>
      </section>
      <section className="panel">
        <h3>3. Pick an AI provider</h3>
        <select value={provider} onChange={(event) => setProvider(event.target.value)}>
          {(state.providers ?? []).map((item: any) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
        <input value={key} onChange={(event) => setKey(event.target.value)} placeholder="Paste API key" style={{ marginTop: 8 }} />
        <button className="primary" type="button" style={{ marginTop: 8 }} onClick={() => post({ action: "llm", provider, key })}>
          Test Connection
        </button>
      </section>
      <section className="panel">
        <h3>4. Optional bots</h3>
        <input value={botName} onChange={(event) => setBotName(event.target.value)} placeholder="Bot name" />
        <button className="ghost" type="button" style={{ marginTop: 8 }} onClick={() => post({ action: "bot", botName })}>
          Add bot
        </button>
        {secret ? <p className="secret">Bot secret (shown once): {secret}</p> : null}
        <div style={{ marginTop: 12 }}>
          <button className="primary" type="button" onClick={() => post({ action: "complete" })}>
            Finish
          </button>
        </div>
      </section>
    </>
  );
}
