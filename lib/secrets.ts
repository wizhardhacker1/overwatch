import { githubApiBase } from "./env";
import { decryptSecret, encryptSecret } from "./crypto-secret";
import { getDb } from "./store";
import { requireUserId } from "./request-context";

export type PublicSecrets = {
  githubLast4: string | null;
  githubLogin: string | null;
  llmLast4: string | null;
  hasGithubToken: boolean;
  hasLlmKey: boolean;
};

function row() {
  return getDb().prepare("SELECT * FROM user_secrets WHERE user_id = ?").get(requireUserId()) as
    | {
        github_token_enc: string | null;
        github_token_last4: string | null;
        github_login: string | null;
        llm_key_enc: string | null;
        llm_key_last4: string | null;
      }
    | undefined;
}

export function getPublicSecrets(): PublicSecrets {
  const current = row();
  return {
    githubLast4: current?.github_token_last4 ?? null,
    githubLogin: current?.github_login ?? null,
    llmLast4: current?.llm_key_last4 ?? null,
    hasGithubToken: Boolean(current?.github_token_enc),
    hasLlmKey: Boolean(current?.llm_key_enc),
  };
}

export const CREDENTIALS_UNREADABLE =
  "Stored credentials can't be decrypted. Re-enter them in the wizard.";

export function storedCredentialsUnreadable(): boolean {
  const current = row();
  if (current?.github_token_enc && !decryptSecret(current.github_token_enc)) return true;
  if (current?.llm_key_enc && !decryptSecret(current.llm_key_enc)) return true;
  return false;
}

export function getGithubTokenForUser(): string | undefined {
  const enc = row()?.github_token_enc;
  return enc ? decryptSecret(enc) ?? undefined : undefined;
}

export function getGithubLoginForUser(): string | undefined {
  return row()?.github_login ?? undefined;
}

export function getLlmKeyForUser(): string | undefined {
  const enc = row()?.llm_key_enc;
  return enc ? decryptSecret(enc) ?? undefined : undefined;
}

export function saveGithubToken(token: string, login: string) {
  const last4 = token.slice(-4);
  getDb()
    .prepare(
      `INSERT INTO user_secrets(user_id, github_token_enc, github_token_last4, github_login)
       VALUES(?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET github_token_enc = excluded.github_token_enc, github_token_last4 = excluded.github_token_last4, github_login = excluded.github_login`,
    )
    .run(requireUserId(), encryptSecret(token), last4, login);
}

export function saveLlmKey(key: string) {
  const last4 = key.slice(-4);
  getDb()
    .prepare(
      `INSERT INTO user_secrets(user_id, llm_key_enc, llm_key_last4)
       VALUES(?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET llm_key_enc = excluded.llm_key_enc, llm_key_last4 = excluded.llm_key_last4`,
    )
    .run(requireUserId(), encryptSecret(key), last4);
}

export async function validateGithubToken(token: string, fetchImpl: typeof fetch = fetch): Promise<{ login: string }> {
  const response = await fetchImpl(`${githubApiBase()}/user`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "User-Agent": "overwatch-dashboard",
    },
  });
  if (!response.ok) throw new Error("github_token_invalid");
  const json = (await response.json()) as { login?: string };
  if (!json.login) throw new Error("github_token_invalid");
  return { login: json.login };
}
