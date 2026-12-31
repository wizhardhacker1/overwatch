"use client";

import { useEffect, useState } from "react";

export default function ProfilePage() {
  const [data, setData] = useState<any>(null);
  const [githubToken, setGithubToken] = useState("");
  const [llmKey, setLlmKey] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useState("");
  const [mfaMessage, setMfaMessage] = useState("");
  const [enroll, setEnroll] = useState<{ secret: string; qrSvg: string } | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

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
    const json = await response.json().catch(() => ({}));
    setMessage(response.ok ? "Saved." : json.error ?? "Save failed");
    if (response.ok) await load();
  }

  async function mfaAction(body: Record<string, string>) {
    setBusy(true);
    setMfaMessage("");
    try {
      const response = await fetch("/api/mfa", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        const text = json.error ?? "MFA update failed";
        setMfaMessage(text);
        setMessage(text);
        return null;
      }
      return json;
    } catch {
      setMfaMessage("MFA request failed. Try again.");
      setMessage("MFA request failed. Try again.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  if (!data) return <p className="muted">Loading profile…</p>;
  const mfa = data.mfa ?? { enabled: false, required: false, recoveryRemaining: 0 };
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
      <section className="panel">
        <h3>Authenticator MFA</h3>
        <p className="muted">
          {mfa.enabled ? `Enabled · ${mfa.recoveryRemaining} recovery codes left` : "Off"}
          {mfa.required ? " · required for every account" : ""}
        </p>
        {mfaMessage ? <p className="banner">{mfaMessage}</p> : null}
        {!mfa.enabled && !enroll ? (
          <button
            className="primary"
            type="button"
            disabled={busy}
            onClick={async () => {
              const json = await mfaAction({ action: "enroll" });
              if (json) {
                setEnroll({ secret: json.secret, qrSvg: json.qrSvg });
                setRecoveryCodes([]);
                setMfaMessage("Scan the QR code, then enter a 6-digit code to confirm.");
                setMessage("Scan the QR code, then enter a 6-digit code to confirm.");
              }
            }}
          >
            Enable authenticator
          </button>
        ) : null}
        {enroll ? (
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const submitted = String(new FormData(event.currentTarget).get("code") ?? code).trim();
              const json = await mfaAction({ action: "confirm", code: submitted });
              if (json) {
                setEnroll(null);
                setCode("");
                setRecoveryCodes(json.recoveryCodes ?? []);
                setMfaMessage("MFA enabled. Save the recovery codes now.");
                setMessage("MFA enabled. Save the recovery codes now.");
                await load();
              }
            }}
          >
            <p className="muted">Works with Google Authenticator, Microsoft Authenticator, Authy, and 1Password.</p>
            <img className="mfa-qr" alt="Authenticator QR code" src={`data:image/svg+xml;utf8,${encodeURIComponent(enroll.qrSvg)}`} />
            <p className="secret">{enroll.secret}</p>
            <input
              name="code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="6-digit code"
              autoComplete="one-time-code"
              inputMode="numeric"
            />
            <button className="primary" type="submit" style={{ marginTop: 8 }} disabled={busy}>
              Confirm and enable
            </button>
          </form>
        ) : null}
        {recoveryCodes.length ? (
          <>
            <p className="muted">Recovery codes are shown once. Store them offline.</p>
            <ul className="secret">
              {recoveryCodes.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </>
        ) : null}
        {mfa.enabled ? (
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
              const action = submitter?.value === "disable" ? "disable" : "regenerate";
              const json = await mfaAction({
                action,
                password: String(form.get("password") ?? password),
                code: String(form.get("code") ?? code),
              });
              if (!json) return;
              setPassword("");
              setCode("");
              if (action === "disable") {
                setRecoveryCodes([]);
                setMfaMessage("MFA disabled.");
                setMessage("MFA disabled.");
              } else {
                setRecoveryCodes(json.recoveryCodes ?? []);
                setMfaMessage("New recovery codes generated.");
                setMessage("New recovery codes generated.");
              }
              await load();
            }}
          >
            <input
              type="password"
              name="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Current password"
            />
            <input
              name="code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="Authenticator or recovery code"
            />
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button className="ghost" type="submit" name="mfaManage" value="regenerate" disabled={busy}>
                Regenerate recovery codes
              </button>
              <button className="ghost" type="submit" name="mfaManage" value="disable" disabled={busy || mfa.required}>
                Disable MFA
              </button>
            </div>
          </form>
        ) : null}
      </section>
    </>
  );
}
