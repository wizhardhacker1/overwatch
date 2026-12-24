import { getPublicSecrets, saveGithubToken, saveLlmKey, validateGithubToken } from "./secrets";
import { userKvGet, userKvSet } from "./store";
import { listProviderStatus } from "./llm/providers";
import { setLlmSettings } from "./llm/settings";

export const GITHUB_TOKEN_URL =
  "https://github.com/settings/personal-access-tokens/new?name=Overwatch&description=Read-only%20Overwatch%20dashboard&contents=read&metadata=read&pull_requests=read&actions=read";

export function wizardState() {
  return {
    step: Number(userKvGet("wizard_step") ?? "1"),
    completed: userKvGet("wizard_completed") === "1",
    secrets: getPublicSecrets(),
    providers: listProviderStatus(),
    githubTokenUrl: GITHUB_TOKEN_URL,
  };
}

export function setWizardStep(step: number) {
  userKvSet("wizard_step", String(Math.min(4, Math.max(1, step))));
  if (step > 4) userKvSet("wizard_completed", "1");
}

export function completeWizard() {
  userKvSet("wizard_completed", "1");
  userKvSet("wizard_step", "4");
}

export async function testGithubConnection(token: string, fetchImpl: typeof fetch = fetch) {
  try {
    const { login } = await validateGithubToken(token, fetchImpl);
    const repos = await fetchImpl("https://api.github.com/user/repos?per_page=5&affiliation=owner", {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "User-Agent": "overwatch-dashboard",
      },
    });
    if (repos.status === 403) {
      return { ok: false, error: "GitHub rate-limited this token. Wait a minute and try again." };
    }
    if (repos.status === 401) {
      return { ok: false, error: "GitHub rejected that token. Create a new fine-grained token and paste it again." };
    }
    if (!repos.ok) {
      return { ok: false, error: "GitHub accepted the token but could not list repositories. Check that Contents and Metadata are set to Read." };
    }
    const list = (await repos.json()) as Array<{ full_name?: string }>;
    saveGithubToken(token, login);
    return { ok: true, login, repos: list.map((repo) => repo.full_name).filter(Boolean).slice(0, 5) };
  } catch {
    return { ok: false, error: "Could not reach GitHub with that token. Check the token and try again." };
  }
}

export async function testLlmConnection(provider: string, key: string, fetchImpl: typeof fetch = fetch) {
  try {
    setLlmSettings({ provider });
    if (key) saveLlmKey(key);
    const base =
      provider === "openai"
        ? "https://api.openai.com/v1/models"
        : provider === "anthropic"
          ? "https://api.anthropic.com/v1/models"
          : provider === "ollama"
            ? "http://127.0.0.1:11434/v1/models"
            : "https://api.x.ai/v1/models";
    const headers: Record<string, string> = { Accept: "application/json" };
    if (provider === "anthropic") {
      headers["x-api-key"] = key;
      headers["anthropic-version"] = "2023-06-01";
    } else if (key) {
      headers.Authorization = `Bearer ${key}`;
    }
    const response = await fetchImpl(base, { headers });
    if (response.status === 401 || response.status === 403) {
      return { ok: false, error: "The AI provider rejected that key. Check the key and try again." };
    }
    if (response.status === 429) {
      return { ok: false, error: "The AI provider rate-limited this key. Wait and try again." };
    }
    if (!response.ok && provider !== "ollama") {
      return { ok: false, error: "The AI provider did not accept the connection test." };
    }
    return { ok: true, provider };
  } catch {
    return { ok: false, error: "Could not reach the AI provider. Check the key and network, then try again." };
  }
}
