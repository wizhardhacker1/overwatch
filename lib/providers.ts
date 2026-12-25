import { decryptSecret, encryptSecret } from "./crypto-secret";
import { requireUserId } from "./request-context";
import { getDb } from "./store";
import { assertBitbucketBaseUrl, assertJiraBaseUrl } from "./ssrf";

function secretsRow() {
  return getDb().prepare("SELECT * FROM user_secrets WHERE user_id = ?").get(requireUserId()) as Record<string, string | null> | undefined;
}

export function publicProviderSecrets() {
  const row = secretsRow();
  return {
    bitbucketLast4: row?.bitbucket_token_last4 ?? null,
    bitbucketUser: row?.bitbucket_user ?? null,
    jiraLast4: row?.jira_token_last4 ?? null,
    jiraEmail: row?.jira_email ?? null,
    jiraBase: row?.jira_base ?? null,
    hasBitbucket: Boolean(row?.bitbucket_token_enc),
    hasJira: Boolean(row?.jira_token_enc),
  };
}

export function getBitbucketAuth(): { user: string; token: string } | null {
  const row = secretsRow();
  if (!row?.bitbucket_token_enc || !row.bitbucket_user) return null;
  const token = decryptSecret(row.bitbucket_token_enc);
  return token ? { user: row.bitbucket_user, token } : null;
}

export function getJiraAuth(): { email: string; token: string; base: string } | null {
  const row = secretsRow();
  if (!row?.jira_token_enc || !row.jira_email || !row.jira_base) return null;
  const token = decryptSecret(row.jira_token_enc);
  return token ? { email: row.jira_email, token, base: row.jira_base } : null;
}

export function saveBitbucket(user: string, token: string) {
  getDb()
    .prepare(
      `INSERT INTO user_secrets(user_id, bitbucket_token_enc, bitbucket_token_last4, bitbucket_user)
       VALUES(?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET bitbucket_token_enc = excluded.bitbucket_token_enc, bitbucket_token_last4 = excluded.bitbucket_token_last4, bitbucket_user = excluded.bitbucket_user`,
    )
    .run(requireUserId(), encryptSecret(token), token.slice(-4), user);
}

export function saveJira(email: string, token: string, base: string) {
  const safeBase = assertJiraBaseUrl(base);
  getDb()
    .prepare(
      `INSERT INTO user_secrets(user_id, jira_token_enc, jira_token_last4, jira_email, jira_base)
       VALUES(?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET jira_token_enc = excluded.jira_token_enc, jira_token_last4 = excluded.jira_token_last4, jira_email = excluded.jira_email, jira_base = excluded.jira_base`,
    )
    .run(requireUserId(), encryptSecret(token), token.slice(-4), email, safeBase);
}

export async function testBitbucket(user: string, token: string, fetchImpl: typeof fetch = fetch) {
  assertBitbucketBaseUrl();
  const auth = Buffer.from(`${user}:${token}`).toString("base64");
  const response = await fetchImpl("https://api.bitbucket.org/2.0/user", {
    headers: { Authorization: `Basic ${auth}`, Accept: "application/json" },
  });
  if (response.status === 401) return { ok: false, error: "Bitbucket rejected that app password or token." };
  if (response.status === 429) return { ok: false, error: "Bitbucket rate-limited this account. Wait and try again." };
  if (!response.ok) return { ok: false, error: "Could not connect to Bitbucket." };
  const json = (await response.json()) as { username?: string; display_name?: string };
  saveBitbucket(user, token);
  return { ok: true, account: json.username ?? json.display_name ?? user };
}

export async function testJira(email: string, token: string, base: string, fetchImpl: typeof fetch = fetch) {
  const origin = assertJiraBaseUrl(base);
  const auth = Buffer.from(`${email}:${token}`).toString("base64");
  const response = await fetchImpl(`${origin}/rest/api/3/myself`, {
    headers: { Authorization: `Basic ${auth}`, Accept: "application/json" },
  });
  if (response.status === 401) return { ok: false, error: "Jira rejected that email or API token." };
  if (response.status === 429) return { ok: false, error: "Jira rate-limited this account. Wait and try again." };
  if (!response.ok) return { ok: false, error: "Could not connect to Jira. Check the site URL." };
  const json = (await response.json()) as { displayName?: string };
  saveJira(email, token, origin);
  return { ok: true, account: json.displayName ?? email };
}

export async function fetchBitbucketSnapshot(fetchImpl: typeof fetch = fetch) {
  const creds = getBitbucketAuth();
  if (!creds) return null;
  const auth = Buffer.from(`${creds.user}:${creds.token}`).toString("base64");
  const repos = await fetchImpl("https://api.bitbucket.org/2.0/repositories?role=member&pagelen=10", {
    headers: { Authorization: `Basic ${auth}`, Accept: "application/json" },
  });
  if (!repos.ok) return { repos: [], pulls: [], pipelines: [] };
  const json = (await repos.json()) as { values?: Array<{ full_name?: string; name?: string }> };
  return { repos: json.values ?? [], pulls: [], pipelines: [] };
}

export async function fetchJiraSprint(fetchImpl: typeof fetch = fetch) {
  const creds = getJiraAuth();
  if (!creds) return null;
  const { cached } = await import("./cache");
  const { cacheTtlMs } = await import("./env");
  const { currentUser } = await import("./request-context");
  return cached(`jira:${currentUser()?.id ?? "anon"}`, cacheTtlMs(), () => loadJiraSprint(creds, fetchImpl));
}

async function loadJiraSprint(
  creds: { email: string; token: string; base: string },
  fetchImpl: typeof fetch,
) {
  const auth = Buffer.from(`${creds.email}:${creds.token}`).toString("base64");
  const boards = await fetchImpl(`${creds.base}/rest/agile/1.0/board?maxResults=5`, {
    headers: { Authorization: `Basic ${auth}`, Accept: "application/json" },
  });
  if (!boards.ok) return null;
  const boardJson = (await boards.json()) as { values?: Array<{ id: number; name: string }> };
  const board = boardJson.values?.[0];
  if (!board) return { name: "No board", committed: 0, completed: 0, progress: 0, source: "jira", atRisk: false };
  const sprints = await fetchImpl(`${creds.base}/rest/agile/1.0/board/${board.id}/sprint?state=active`, {
    headers: { Authorization: `Basic ${auth}`, Accept: "application/json" },
  });
  const sprintJson = sprints.ok ? ((await sprints.json()) as { values?: Array<{ id: number; name: string }> }) : { values: [] };
  const sprint = sprintJson.values?.[0];
  if (!sprint) return { name: board.name, committed: 0, completed: 0, progress: 0, source: "jira", atRisk: false };
  const issues = await fetchImpl(`${creds.base}/rest/agile/1.0/sprint/${sprint.id}/issue?maxResults=50`, {
    headers: { Authorization: `Basic ${auth}`, Accept: "application/json" },
  });
  const issueJson = issues.ok ? ((await issues.json()) as { issues?: Array<{ fields?: { status?: { statusCategory?: { key?: string } }; issuetype?: { name?: string } } }> }) : { issues: [] };
  const list = issueJson.issues ?? [];
  const completed = list.filter((issue) => issue.fields?.status?.statusCategory?.key === "done").length;
  return {
    source: "jira",
    name: sprint.name,
    committed: list.length,
    completed,
    progress: list.length ? Math.round((completed / list.length) * 100) : 0,
    atRisk: list.length ? completed / list.length < 0.5 : false,
  };
}
