"use client";

import { useEffect, useState } from "react";

export function CountUp({ value, suffix = "" }: { value: number | string; suffix?: string }) {
  const numeric = typeof value === "number" ? value : Number(value);
  const [shown, setShown] = useState(Number.isFinite(numeric) ? 0 : value);

  useEffect(() => {
    if (!Number.isFinite(numeric)) {
      setShown(value);
      return;
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setShown(numeric);
      return;
    }
    const start = performance.now();
    const duration = 700;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      setShown(Math.round(numeric * t * 10) / 10);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [numeric, value]);

  return (
    <span className="value readout">
      {shown}
      {suffix}
    </span>
  );
}
