"use client";

import { useEffect, useState } from "react";

export function useDashboard<T = any>() {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const response = await fetch("/api/dashboard", { credentials: "same-origin" });
        if (!response.ok) throw new Error("Dashboard request failed. Refresh and try again.");
        const json = (await response.json()) as T;
        if (!cancelled) setData(json);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "load_failed");
      }
    }
    load();
    const timer = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  return { data, error };
}

export function statusDot(status: string) {
  if (status === "healthy" || status === "online" || status === "approved") return "ok";
  if (status === "at_risk" || status === "pending" || status === "idle") return "warn";
  return "bad";
}
