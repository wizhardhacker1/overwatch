const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function sanitizeText(input: unknown, max = 240): string {
  if (typeof input !== "string") return "";
  return input.replace(CONTROL, "").replace(/\s+/g, " ").trim().slice(0, max);
}

export function truncateTitle(input: unknown, max = 80): string {
  const text = sanitizeText(input, max + 8);
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

export function safeHttpUrl(input: unknown): string | null {
  if (typeof input !== "string" || input.length > 500) return null;
  try {
    const url = new URL(input);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}
