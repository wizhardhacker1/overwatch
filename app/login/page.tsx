"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/Logo";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [appName, setAppName] = useState("Overwatch");

  useEffect(() => {
    fetch("/api/branding")
      .then((res) => res.json())
      .then((data) => setAppName(data.appName ?? "Overwatch"))
      .catch(() => undefined);
  }, []);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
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
    router.push(next.wizardCompleted ? "/" : "/wizard");
    router.refresh();
  }

  return (
    <div className="login-wrap">
      <form className="panel login" onSubmit={onSubmit}>
        <Logo name={appName} />
        <p className="muted">Sign in to mission control</p>
        <label>
          Username
          <input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" />
        </label>
        <label>
          Password
          <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" />
        </label>
        {error ? <p className="banner">{error}</p> : null}
        <button type="submit">Enter</button>
      </form>
    </div>
  );
}
