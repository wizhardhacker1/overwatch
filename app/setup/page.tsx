"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function SetupPage() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    const response = await fetch("/api/setup", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token, username, password }),
    });
    if (!response.ok) {
      setError("Setup failed. Check the setup token from the data volume and try again.");
      return;
    }
    router.push("/wizard");
  }

  return (
    <div className="login-wrap">
      <form className="panel login" onSubmit={onSubmit}>
        <h1>Overwatch setup</h1>
        <p className="muted">Paste the one-time setup token from the data volume file named setup-token.</p>
        <label>
          Setup token
          <input value={token} onChange={(event) => setToken(event.target.value)} />
        </label>
        <label>
          Admin username
          <input value={username} onChange={(event) => setUsername(event.target.value)} />
        </label>
        <label>
          Admin password
          <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
        </label>
        {error ? <p className="banner">{error}</p> : null}
        <button type="submit">Create admin</button>
      </form>
    </div>
  );
}
