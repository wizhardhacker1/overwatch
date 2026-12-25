import { defaultAppName, defaultAssistantName } from "./env";
import { sanitizeText } from "./safe";
import { kvGet, kvSet } from "./store";

export type Branding = {
  appName: string;
  assistantName: string;
};

export function getBranding(): Branding {
  return {
    appName: sanitizeText(kvGet("app_name") ?? defaultAppName(), 60) || "Overwatch",
    assistantName: sanitizeText(kvGet("assistant_name") ?? defaultAssistantName(), 60) || "Overwatch",
  };
}

export function setBranding(input: { appName?: string; assistantName?: string }): Branding {
  if (input.appName !== undefined) {
    kvSet("app_name", sanitizeText(input.appName, 60) || defaultAppName());
  }
  if (input.assistantName !== undefined) {
    kvSet("assistant_name", sanitizeText(input.assistantName, 60) || defaultAssistantName());
  }
  return getBranding();
}
