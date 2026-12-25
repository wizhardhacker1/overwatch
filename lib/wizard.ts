import { githubApiBase, llmBaseUrlFromEnv } from "./env";
import { CREDENTIALS_UNREADABLE, getLlmKeyForUser, getPublicSecrets, saveGithubToken, saveLlmKey, storedCredentialsUnreadable, validateGithubToken } from "./secrets";
import { userKvGet, userKvSet } from "./store";
import { listProviderStatus } from "./llm/providers";
import { setLlmSettings } from "./llm/settings";
import { mapProviderFailure, mapProviderStatus, modelsFromBody } from "./llm/connect";

export const GITHUB_TOKEN_URL =
  "https://github.com/settings/personal-access-tokens/new?name=Overwatch&description=Read-only%20Overwatch%20dashboard&contents=read&metadata=read&pull_requests=read&actions=read";
export const XAI_KEY_URL = "https://console.x.ai/";
export const BITBUCKET_TOKEN_URL = "https://bitbucket.org/account/settings/app-passwords/";
export const JIRA_TOKEN_URL = "https://id.atlassian.com/manage-profile/security/api-tokens";

export function wizardState() {
  return {
    step: Number(userKvGet("wizard_step") ?? "1"),
    completed: userKvGet("wizard_completed") === "1",
    secrets: getPublicSecrets(),
    credentialsError: storedCredentialsUnreadable() ? CREDENTIALS_UNREADABLE : null,
    providers: listProviderStatus(),
    githubTokenUrl: GITHUB_TOKEN_URL,
    xaiKeyUrl: XAI_KEY_URL,
    bitbucketTokenUrl: BITBUCKET_TOKEN_URL,
    jiraTokenUrl: JIRA_TOKEN_URL,
    llm: {
      provider: userKvGet("llm_provider"),
      model: userKvGet("llm_model"),
      models: (userKvGet("llm_models") ?? "").split(",").filter(Boolean),
      lastError: userKvGet("llm_last_error"),
    },
    githubError: userKvGet("github_last_error"),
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

function modelsUrl(provider: string): string {
  if (provider === "openai") return "https://api.openai.com/v1/models";
  if (provider === "anthropic") return "https://api.anthropic.com/v1/models";
  if (provider === "ollama") return "http://127.0.0.1:11434/v1/models";
  return "https://api.grok.com/v1/models";
}

export async function testGithubConnection(token: string, fetchImpl: typeof fetch = fetch) {
  try {
    const { login } = await validateGithubToken(token, fetchImpl);
    const repos = await fetchImpl(`${githubApiBase()}/user/repos?per_page=5&affiliation=owner`, {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "User-Agent": "overwatch-dashboard",
      },
      signal: AbortSignal.timeout(15000),
    });
    if (repos.status === 403) {
      const error = "GitHub rate-limited this token. Wait a minute and try again.";
      userKvSet("github_last_error", error);
      return { ok: false, error };
    }
    if (repos.status === 401) {
      const error = "GitHub rejected that token. Create a new fine-grained token and paste it again.";
      userKvSet("github_last_error", error);
      return { ok: false, error };
    }
    if (!repos.ok) {
      const error = "GitHub accepted the token but could not list repositories. Check that Contents and Metadata are set to Read.";
      userKvSet("github_last_error", error);
      return { ok: false, error };
    }
    const list = (await repos.json()) as Array<{ full_name?: string }>;
    saveGithubToken(token, login);
    userKvSet("github_last_error", "");
    return { ok: true, login, repos: list.map((repo) => repo.full_name).filter(Boolean).slice(0, 5) };
  } catch (error) {
    const mapped = mapProviderFailure(error, token);
    const message = mapped.code === "network" ? "Could not reach GitHub. Check the token and network, then try again." : mapped.error.replace("AI provider", "GitHub");
    userKvSet("github_last_error", message);
    return { ok: false, error: message };
  }
}

export async function testLlmConnection(provider: string, key: string, fetchImpl: typeof fetch = fetch) {
  const probeKey = key || getLlmKeyForUser() || "";
  const headers: Record<string, string> = { Accept: "application/json" };
  if (provider === "anthropic") {
    headers["x-api-key"] = probeKey;
    headers["anthropic-version"] = "2023-06-01";
  } else if (probeKey) {
    headers.Authorization = `Bearer ${probeKey}`;
  }

  const override = llmBaseUrlFromEnv();
  const urls = override
    ? [`${override.replace(/\/$/, "")}/models`]
    : provider === "xai" || provider === "openai_compatible" || !provider
      ? ["https://api.grok.com/v1/models", "https://api.x.ai/v1/models"]
      : [modelsUrl(provider)];

  let lastFailure = mapProviderFailure(new Error("no response"), probeKey);
  for (const url of urls) {
    try {
      const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(15000) });
      const text = await response.text();
      if (!response.ok && !(provider === "ollama" && response.status < 500)) {
        lastFailure = mapProviderStatus(response.status, text, probeKey);
        if (lastFailure.code === "unauthorized" || response.status === 403 || response.status === 429) {
          userKvSet("llm_last_error", lastFailure.error);
          return lastFailure;
        }
        continue;
      }
      let models: string[] = [];
      try {
        models = modelsFromBody(JSON.parse(text));
      } catch {
        models = [];
      }
      if (key) saveLlmKey(key);
      setLlmSettings({ provider: provider || "xai" });
      userKvSet("llm_models", models.join(","));
      userKvSet("llm_last_error", "");
      return { ok: true, provider: provider || "xai", models, endpoint: url };
    } catch (error) {
      lastFailure = mapProviderFailure(error, probeKey);
    }
  }
  userKvSet("llm_last_error", lastFailure.error);
  return lastFailure;
}
