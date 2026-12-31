"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/Logo";

type EnrollState = {
  secret: string;
  qrSvg: string;
};

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [appName, setAppName] = useState("Overwatch");
  const [step, setStep] = useState<"password" | "mfa" | "enroll" | "recovery">("password");
  const [enroll, setEnroll] = useState<EnrollState | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [wizardCompleted, setWizardCompleted] = useState(true);
  const [mustChangePassword, setMustChangePassword] = useState(false);

  useEffect(() => {
    fetch("/api/branding")
      .then((res) => res.json())
      .then((data) => setAppName(data.appName ?? "Overwatch"))
      .catch(() => undefined);
  }, []);

  function finish(next: { wizardCompleted?: boolean; mustChangePassword?: boolean }) {
    if (next.mustChangePassword) {
      router.push("/change-password");
      router.refresh();
      return;
    }
    router.push(next.wizardCompleted ? "/" : "/wizard");
    router.refresh();
  }

  async function startForcedEnroll() {
    const response = await fetch("/api/mfa", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "enroll" }),
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError("Could not start authenticator enrollment.");
      return;
    }
    setEnroll({ secret: json.secret, qrSvg: json.qrSvg });
    setStep("enroll");
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (step === "password") {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (!response.ok) {
        setError("Sign-in failed.");
        return;
      }
      const next = await response.json().catch(() => ({}));
      if (next.mfaRequired) {
        setStep("mfa");
        return;
      }
      if (next.mfaEnrollmentRequired) {
        await startForcedEnroll();
        return;
      }
      finish(next);
      return;
    }
    if (step === "mfa") {
      const response = await fetch("/api/auth/mfa", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
      });
      if (!response.ok) {
        setError("Sign-in failed.");
        return;
      }
      const next = await response.json().catch(() => ({}));
      finish(next);
      return;
    }
    if (step === "enroll") {
      const response = await fetch("/api/mfa", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "confirm", code }),
      });
      const next = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError("That code was not accepted.");
        return;
      }
      setRecoveryCodes(next.recoveryCodes ?? []);
      setWizardCompleted(Boolean(next.wizardCompleted));
      setMustChangePassword(Boolean(next.mustChangePassword));
      setStep("recovery");
    }
  }

  return (
    <div className="login-wrap">
      <form className="panel login" onSubmit={onSubmit}>
        <Logo name={appName} />
        <p className="muted">Sign in to mission control</p>
        {step === "password" ? (
          <>
            <label>
              Username
              <input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" />
            </label>
            <label>
              Password
              <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" />
            </label>
          </>
        ) : null}
        {step === "mfa" ? (
          <label>
            Authenticator or recovery code
            <input
              value={code}
              onChange={(event) => setCode(event.target.value)}
              autoComplete="one-time-code"
              inputMode="numeric"
            />
          </label>
        ) : null}
        {step === "enroll" && enroll ? (
          <>
            <p className="muted">Scan this QR code with Google Authenticator, Microsoft Authenticator, Authy, or 1Password.</p>
            <img
              className="mfa-qr"
              alt="Authenticator QR code"
              src={`data:image/svg+xml;utf8,${encodeURIComponent(enroll.qrSvg)}`}
            />
            <p className="secret">{enroll.secret}</p>
            <label>
              6-digit code
              <input value={code} onChange={(event) => setCode(event.target.value)} autoComplete="one-time-code" inputMode="numeric" />
            </label>
          </>
        ) : null}
        {step === "recovery" ? (
          <>
            <p className="muted">Save these recovery codes now. Each code works once.</p>
            <ul className="secret">
              {recoveryCodes.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <button type="button" onClick={() => finish({ wizardCompleted, mustChangePassword })}>
              Continue
            </button>
          </>
        ) : null}
        {error ? <p className="banner">{error}</p> : null}
        {step !== "recovery" ? <button type="submit">{step === "password" ? "Enter" : "Verify"}</button> : null}
      </form>
    </div>
  );
}
