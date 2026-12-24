"use client";

import { useEffect, useState } from "react";

type Turn = { role: "user" | "assistant"; content: string };

export function ChatPanel({ assistantName }: { assistantName: string }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/chat", { credentials: "same-origin" })
      .then((res) => res.json())
      .then((data) => setEnabled(Boolean(data.enabled)))
      .catch(() => setEnabled(false));
  }, []);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (!question.trim() || busy || !enabled) return;
    const nextHistory = [...history, { role: "user" as const, content: question.trim() }];
    setHistory(nextHistory);
    setQuestion("");
    setBusy(true);
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: nextHistory[nextHistory.length - 1].content, history: history.slice(-8) }),
      });
      const contentType = response.headers.get("content-type") ?? "";
      if (contentType.includes("application/json")) {
        const data = await response.json();
        setHistory([...nextHistory, { role: "assistant", content: data.reason ?? "Chat is disabled." }]);
        if (data.disabled) setEnabled(false);
        return;
      }
      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let assistant = "";
      setHistory([...nextHistory, { role: "assistant", content: "" }]);
      if (reader) {
        let buffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split("\n\n");
          buffer = parts.pop() ?? "";
          for (const part of parts) {
            const line = part.replace(/^data: /, "");
            if (line === "[DONE]") continue;
            try {
              const json = JSON.parse(line) as { text?: string; error?: string };
              if (json.text) assistant += json.text;
              if (json.error) assistant = "The assistant could not complete that request.";
            } catch {
              /* ignore */
            }
            setHistory([...nextHistory, { role: "assistant", content: assistant }]);
          }
        }
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <h3>Ask {assistantName}</h3>
      {enabled === false ? (
        <p className="banner">Chat is disabled until an LLM API key is configured on the server.</p>
      ) : null}
      <div className="chat-log">
        {history.map((turn, index) => (
          <div key={index} className="bubble">
            <div className="dim">{turn.role === "user" ? "You" : assistantName}</div>
            <div>{turn.content}</div>
          </div>
        ))}
      </div>
      <form className="chat-form" onSubmit={send}>
        <input
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder={`Message ${assistantName}…`}
          disabled={!enabled || busy}
        />
        <button type="submit" disabled={!enabled || busy}>
          Send
        </button>
      </form>
      <p className="dim">Ask about repos, PRs, builds, security, or bot status. The model is called only when you send a message.</p>
    </section>
  );
}
