"use client";

import { useEffect, useMemo, useState } from "react";

type Status = "idle" | "testing" | "ok" | "fail";

export default function WizardPage() {
  const [state, setState] = useState<any>(null);
  const [summary, setSummary] = useState(false);
  const [github, setGithub] = useState("");
  const [provider, setProvider] = useState("xai");
  const [llmKey, setLlmKey] = useState("");
  const [bbUser, setBbUser] = useState("");
  const [bbToken, setBbToken] = useState("");
  const [jiraEmail, setJiraEmail] = useState("");
  const [jiraToken, setJiraToken] = useState("");
  const [jiraBase, setJiraBase] = useState("https://your-site.atlassian.net");
  const [botName, setBotName] = useState("");
  const [secret, setSecret] = useState("");
  const [status, setStatus] = useState<Record<string, { state: Status; detail: string }>>({});

  async function load() {
    const response = await fetch("/api/wizard", { credentials: "same-origin" });
    setState(await response.json());
  }

  useEffect(() => {
    load().catch(() => setStatus({ load: { state: "fail", detail: "Could not load the setup wizard." } }));
  }, []);

  async function post(action: string, body: Record<string, unknown>) {
    setStatus((prev) => ({ ...prev, [action]: { state: "testing", detail: "Testing…" } }));
    const response = await fetch("/api/wizard", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, ...body }),
    });
    const data = await response.json();
    if (data.secret) setSecret(data.secret);
    if (!response.ok || data.ok === false) {
      setStatus((prev) => ({ ...prev, [action]: { state: "fail", detail: data.error ?? "That step failed." } }));
      return data;
    }
    const detail =
      action === "github"
        ? `Connected as ${data.login}. Repos: ${(data.repos ?? []).join(", ") || "none listed"}`
        : action === "llm"
          ? `Connected. Models: ${(data.models ?? []).slice(0, 6).join(", ") || "list unavailable"}`
          : "Connected.";
    setStatus((prev) => ({ ...prev, [action]: { state: "ok", detail } }));
    await load();
    return data;
  }

  const checks = useMemo(() => {
    const githubOk = Boolean(state?.secrets?.githubLogin) || status.github?.state === "ok";
    const llmOk = (Boolean(state?.secrets?.hasLlmKey) && !state?.llm?.lastError) || status.llm?.state === "ok";
    return [githubOk, llmOk];
  }, [state, status]);
  const progress = Math.round((checks.filter(Boolean).length / checks.length) * 100);

  if (!state) return <p className="muted">Loading wizard…</p>;

  if (summary) {
    return (
      <>
        <p className="kicker">SETUP SUMMARY</p>
        <h2>What is connected</h2>
        <section className="panel">
          <StatusRow label="GitHub" required ok={Boolean(state.secrets?.githubLogin)} detail={state.secrets?.githubLogin ? `Connected as ${state.secrets.githubLogin}` : "Not configured"} />
          <StatusRow label="AI provider" required ok={Boolean(state.secrets?.hasLlmKey)} detail={state.secrets?.hasLlmKey ? `Key saved, ending ${state.secrets.llmLast4}` : "Not configured"} />
          <StatusRow label="Bitbucket" ok={false} detail="Optional. Connect later from this wizard." />
          <StatusRow label="Jira" ok={false} detail="Optional. Connect later from this wizard." />
        </section>
        <button className="primary" type="button" onClick={() => post("complete", {}).then(() => { window.location.href = "/"; })}>
          Finish and open Overwatch
        </button>
        <button className="ghost" type="button" style={{ marginLeft: 8 }} onClick={() => setSummary(false)}>
          Back to checklist
        </button>
      </>
    );
  }

  return (
    <>
      <p className="kicker">SETUP CHECKLIST</p>
      <h2>Connect Overwatch</h2>
      <p className="muted">Required items must succeed before chat and live GitHub data work. Optional items can wait.</p>
      {state.credentialsError ? <p className="banner">{state.credentialsError}</p> : null}
      <div className="progress" aria-label="Setup progress">
        <span style={{ width: `${progress}%` }} />
      </div>
      <p className="mono">{progress}% of required connections</p>

      <IntegrationCard
        title="GitHub"
        required
        status={status.github}
        configured={Boolean(state.secrets?.githubLogin) && !state.githubError}
        configuredDetail={state.githubError || (state.secrets?.githubLogin ? `Connected as ${state.secrets.githubLogin}, token ending ${state.secrets.githubLast4}` : "Not configured")}
        help={
          <>
            Create a fine-grained token with read-only Contents, Metadata, Pull requests, Actions, and Dependabot alerts.{" "}
            <a href={state.githubTokenUrl} target="_blank" rel="noreferrer">Open GitHub token page</a>
          </>
        }
      >
        <input value={github} onChange={(event) => setGithub(event.target.value)} placeholder="Paste GitHub token" type="password" />
        <button className="primary" type="button" onClick={() => post("github", { token: github })}>Save and test</button>
      </IntegrationCard>

      <IntegrationCard
        title="AI provider"
        required
        status={status.llm}
        configured={Boolean(state.secrets?.hasLlmKey) && !state.llm?.lastError}
        configuredDetail={state.llm?.lastError || (state.secrets?.hasLlmKey ? `Connected. Key ending ${state.secrets.llmLast4}. Models: ${(state.llm?.models ?? []).slice(0, 6).join(", ") || "not listed yet"}` : "Not configured")}
        help={
          <>
            Create an xAI key and paste it here. Overwatch tests <span className="mono">GET /v1/models</span> and does not spend chat tokens.{" "}
            <a href={state.xaiKeyUrl} target="_blank" rel="noreferrer">Open xAI console</a>
          </>
        }
      >
        <select value={provider} onChange={(event) => setProvider(event.target.value)}>
          {(state.providers ?? []).map((item: any) => (
            <option key={item.id} value={item.id}>{item.label}</option>
          ))}
        </select>
        <input value={llmKey} onChange={(event) => setLlmKey(event.target.value)} placeholder="Paste API key" type="password" />
        <button className="primary" type="button" onClick={() => post("llm", { provider, key: llmKey })}>Save and test</button>
      </IntegrationCard>

      <IntegrationCard title="Bitbucket" status={status.bitbucket} configured={false} configuredDetail="Optional. Not configured" help={<a href={state.bitbucketTokenUrl} target="_blank" rel="noreferrer">Create a Bitbucket app password</a>}>
        <input value={bbUser} onChange={(event) => setBbUser(event.target.value)} placeholder="Bitbucket username" />
        <input value={bbToken} onChange={(event) => setBbToken(event.target.value)} placeholder="App password" type="password" />
        <button className="ghost" type="button" onClick={() => post("bitbucket", { user: bbUser, token: bbToken })}>Save and test</button>
      </IntegrationCard>

      <IntegrationCard title="Jira" status={status.jira} configured={false} configuredDetail="Optional. Not configured" help={<a href={state.jiraTokenUrl} target="_blank" rel="noreferrer">Create a Jira API token</a>}>
        <input value={jiraBase} onChange={(event) => setJiraBase(event.target.value)} placeholder="https://your-site.atlassian.net" />
        <input value={jiraEmail} onChange={(event) => setJiraEmail(event.target.value)} placeholder="Jira email" />
        <input value={jiraToken} onChange={(event) => setJiraToken(event.target.value)} placeholder="Jira API token" type="password" />
        <button className="ghost" type="button" onClick={() => post("jira", { email: jiraEmail, token: jiraToken, base: jiraBase })}>Save and test</button>
      </IntegrationCard>

      <IntegrationCard title="Bots" status={status.bot} configured={false} configuredDetail="Optional" help="Add a bot to get a webhook secret. The secret is shown once.">
        <input value={botName} onChange={(event) => setBotName(event.target.value)} placeholder="Bot name" />
        <button className="ghost" type="button" onClick={() => post("bot", { botName })}>Add bot</button>
        {secret ? <p className="secret">Bot secret (shown once): {secret}</p> : null}
      </IntegrationCard>

      <button className="primary" type="button" onClick={() => setSummary(true)}>Review summary</button>
    </>
  );
}

function StatusRow({ label, detail, ok, required }: { label: string; detail: string; ok: boolean; required?: boolean }) {
  return (
    <div className="row">
      <div>
        <strong>{label}</strong> {required ? <span className="kicker">REQUIRED</span> : <span className="dim">OPTIONAL</span>}
        <div className="muted">{detail}</div>
      </div>
      <span className={`dot ${ok ? "ok" : "warn"}`} />
    </div>
  );
}

function IntegrationCard({
  title,
  required,
  status,
  configured,
  configuredDetail,
  help,
  children,
}: {
  title: string;
  required?: boolean;
  status?: { state: Status; detail: string };
  configured: boolean;
  configuredDetail: string;
  help: React.ReactNode;
  children: React.ReactNode;
}) {
  const state = status?.state ?? (configured ? "ok" : configuredDetail && configuredDetail !== "Not configured" && !configuredDetail.startsWith("Optional") ? "fail" : "idle");
  const label = state === "testing" ? "Testing" : state === "ok" ? "Connected" : state === "fail" ? "Failed" : "Not configured";
  return (
    <section className="panel integration-card">
      <div className="row">
        <div>
          <div className="kicker">{required ? "REQUIRED" : "OPTIONAL"}</div>
          <h3>{title}</h3>
        </div>
        <div className={`status-pill ${state}`}>{label}</div>
      </div>
      <p className="muted">{status?.detail ?? configuredDetail}</p>
      <p className="dim">{help}</p>
      <div className="stack">{children}</div>
    </section>
  );
}
