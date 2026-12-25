export function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();
  return trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
}

export function extractBalancedObject(raw: string): string | null {
  const text = stripMarkdownFences(raw);
  const start = text.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === "\"") inString = false;
      continue;
    }
    if (char === "\"") {
      inString = true;
      continue;
    }
    if (char === "{") depth += 1;
    if (char === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(start, index + 1);
    }
  }
  return text.slice(start);
}

export function stripTrailingCommas(raw: string): string {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index];
    if (inString) {
      out += char;
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === "\"") inString = false;
      continue;
    }
    if (char === "\"") {
      inString = true;
      out += char;
      continue;
    }
    if (char === ",") {
      let look = index + 1;
      while (look < raw.length && /\s/.test(raw[look] ?? "")) look += 1;
      if (raw[look] === "}" || raw[look] === "]") continue;
    }
    out += char;
  }
  return out;
}

function closeTruncatedJson(raw: string): string {
  let inString = false;
  let escaped = false;
  const stack: string[] = [];
  for (const char of raw) {
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === "\"") inString = false;
      continue;
    }
    if (char === "\"") inString = true;
    else if (char === "{") stack.push("}");
    else if (char === "[") stack.push("]");
    else if ((char === "}" || char === "]") && stack.length) stack.pop();
  }
  let closed = raw;
  if (inString) closed += "\"";
  closed = closed.replace(/,\s*$/, "");
  while (stack.length) closed += stack.pop();
  return closed;
}

export function parseJsonObject(raw: string): { value: Record<string, unknown>; recovered: boolean } {
  const extracted = extractBalancedObject(raw);
  if (!extracted) throw new Error("invalid_analysis");
  const cleaned = stripTrailingCommas(extracted);
  try {
    const value = JSON.parse(cleaned) as unknown;
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid_analysis");
    return { value: value as Record<string, unknown>, recovered: false };
  } catch (error) {
    if (error instanceof Error && error.message === "invalid_analysis") throw error;
    const repaired = stripTrailingCommas(closeTruncatedJson(cleaned));
    try {
      const value = JSON.parse(repaired) as unknown;
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("analysis_truncated");
      return { value: value as Record<string, unknown>, recovered: true };
    } catch {
      throw new Error("analysis_truncated");
    }
  }
}
