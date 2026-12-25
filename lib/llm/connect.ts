export type ProviderFailure = {
  ok: false;
  code: "dns" | "tls" | "timeout" | "unauthorized" | "forbidden" | "not_found" | "rate_limited" | "network" | "provider";
  error: string;
};

export type ProviderSuccess = {
  ok: true;
  status: number;
  models: string[];
};

function sanitizeProviderText(raw: string, key: string): string {
  let text = raw.replace(/\s+/g, " ").trim().slice(0, 240);
  if (key) text = text.split(key).join("[redacted]");
  text = text.replace(/(?:xai-|sk-|ghp_|github_pat_)[A-Za-z0-9._-]+/g, "[redacted]");
  return text;
}

function causeCode(error: unknown): string {
  if (!error || typeof error !== "object") return "";
  const record = error as { code?: string; cause?: { code?: string; message?: string }; name?: string; message?: string };
  return String(record.cause?.code || record.code || record.name || record.message || "");
}

export function mapProviderFailure(error: unknown, key = ""): ProviderFailure {
  const code = causeCode(error).toUpperCase();
  const message = sanitizeProviderText(error instanceof Error ? error.message : String(error), key);
  if (/ENOTFOUND|EAI_AGAIN|ERR_NAME_NOT_RESOLVED|DNS/.test(code) || /ENOTFOUND|getaddrinfo/i.test(message)) {
    return { ok: false, code: "dns", error: "DNS lookup failed for the AI provider host. Check DNS and try again." };
  }
  if (/CERT|TLS|SSL|UNABLE_TO_VERIFY|DEPTH_ZERO/.test(code) || /certificate|TLS/i.test(message)) {
    return { ok: false, code: "tls", error: "TLS certificate check failed while contacting the AI provider." };
  }
  if (/TIMEOUT|ABORT|UND_ERR_CONNECT_TIMEOUT|UND_ERR_HEADERS_TIMEOUT/.test(code) || /timeout|aborted/i.test(message)) {
    return { ok: false, code: "timeout", error: "The AI provider did not respond before the connection timed out." };
  }
  return { ok: false, code: "network", error: `Could not reach the AI provider. ${message}`.trim() };
}

export function mapProviderStatus(status: number, body: string, key = ""): ProviderFailure {
  const detail = sanitizeProviderText(body, key);
  if (status === 401 || (status === 400 && /incorrect api key|invalid api key|unauthenticated/i.test(body))) {
    return { ok: false, code: "unauthorized", error: `The AI provider rejected that key (${status}). ${detail}`.trim() };
  }
  if (status === 403) {
    return { ok: false, code: "forbidden", error: `The AI provider refused this key (403). Check credits and model access. ${detail}`.trim() };
  }
  if (status === 404) {
    return { ok: false, code: "not_found", error: `The AI provider endpoint or model was not found (404). ${detail}`.trim() };
  }
  if (status === 429) {
    return { ok: false, code: "rate_limited", error: `The AI provider rate-limited this key (429). Wait and try again. ${detail}`.trim() };
  }
  return { ok: false, code: "provider", error: `The AI provider returned HTTP ${status}. ${detail}`.trim() };
}

export function modelsFromBody(body: unknown): string[] {
  if (!body || typeof body !== "object") return [];
  const data = (body as { data?: Array<{ id?: string }> }).data;
  if (!Array.isArray(data)) return [];
  return data.map((item) => item.id).filter((id): id is string => Boolean(id)).slice(0, 12);
}
