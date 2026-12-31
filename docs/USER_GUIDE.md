# Overwatch user guide

Overwatch is a single pane for engineering managers, Scrum Masters, and DevOps. It answers three questions: are we spending too much time on bugs, is the release pipeline healthy, and are we on track for the sprint?

## First login

1. Open `http://localhost:3000`.
2. Sign in with the admin username and password from `.env`.
3. If no admin was bootstrapped, open `/setup` and paste the one-time token from the data volume file `setup-token`.

## Setup wizard

Open **Wizard**.

1. Confirm the signed-in account.
2. Connect GitHub, then optionally Bitbucket and Jira.
3. Pick an LLM provider and test the key.
4. Optionally add a bot, then Finish.

Each user repeats the wizard for their own tokens. Secrets stay on the server. After save, the UI shows only the last 4 characters.

## Connect GitHub

1. Open [fine-grained token settings](https://github.com/settings/personal-access-tokens/new).
2. Resource owner: your account or org.
3. Repository access: the repos Overwatch should read.
4. Permissions, all **Read**:
   - Contents
   - Metadata
   - Pull requests
   - Actions
   - Dependabot alerts
   - Secret scanning alerts, if available
5. Paste the token in the wizard and click **Test Connection**.

Least privilege: do not grant write scopes.

## Connect Bitbucket Cloud

1. In Bitbucket, open **Personal settings → App passwords**.
2. Create a password with **Read** on Account, Repositories, Pull requests, and Pipelines.
3. In the wizard, enter the Bitbucket username and app password, then **Test Bitbucket**.

Overwatch only calls `https://api.bitbucket.org`.

## Connect Jira Cloud

1. Open [Atlassian API tokens](https://id.atlassian.com/manage-profile/security/api-tokens).
2. Create a token. Jira Cloud tokens inherit the user's read access; use a dedicated read-only Jira user if you need tighter control.
3. Site URL must be `https://your-site.atlassian.net`.
4. Enter site URL, Atlassian email, and token, then **Test Jira**.

Self-hosted Jira is blocked unless an admin later allowlists it.

## Connect an LLM provider

xAI is the default. Create a key at the provider console, paste it in the wizard, and click **Test Connection**. The key is never returned to the browser. If no key is set, Ask Overwatch stays disabled.

## Add bots

Open **Agents → Add bot**. Copy the webhook secret when it is shown; it is not shown again. Bots send signed events to `/api/webhooks/agent` with `X-OW-User`, `X-OW-Bot-Id`, `X-OW-Timestamp`, and `X-OW-Signature`.

## Add users and roles

Admins open **Users**, create a user with a temporary password, or disable an account. Roles are `admin` and `user`. Users cannot read another user's tokens, bots, or local roadmap items.

## Views

### Overview

How to read: the KPI strip is deploy frequency, lead time, bug ratio, and sprint progress. Alerts name the bottleneck.

What to do: click an alert to open the drill-down. If the page says sample data, connect GitHub first.

### Delivery / DORA

How to read: higher deploy frequency and lower lead time, change-fail rate, and MTTR are healthier. Cycle time shows where PRs wait.

What to do: if pickup or review hours dominate, add reviewers. If change-fail rate rises, freeze risky deploys and inspect CI.

### Quality

How to read: coverage `not_configured` means no report was uploaded. Bug ratio rising means more open defects relative to open PRs.

What to do: register a bot on **Agents**, set `OVERWATCH_URL`, `OVERWATCH_USER`, `OVERWATCH_BOT_ID`, and `OVERWATCH_BOT_SECRET`, then upload with `scripts/upload-coverage.mjs`. Triage high/critical alerts, and split oversized PRs.

## Coverage

1. Open **Agents** or the wizard and create a bot. Copy the bot ID. Save the secret when it is shown once.
2. Add the four repository secrets listed above. `OVERWATCH_URL` is the Overwatch origin, for example `https://overwatch.example.com`. `OVERWATCH_USER` is the signed-in username that owns the bot.
3. CI on `main` uploads `coverage/coverage-summary.json`. Other projects can pass `--percent` after `pytest-cov` or any tool that prints a 0–100 line rate.

```bash
node scripts/upload-coverage.mjs --percent 81.5 --repo owner/name
```

### Sprint

How to read: progress is completed / committed. Burndown should fall toward zero. Jira is used when connected; otherwise GitHub milestones.

What to do: if progress lags the calendar, cut scope or swarm the blocked items.

### Health

How to read: pipeline pass rate, probe status, and open incidents.

What to do: add a public https probe. Private IPs are rejected. Restore incidents to feed MTTR.

### CI/CD

How to read: each stage is queued, running, passed, failed, or skipped. The running stage is highlighted.

What to do: open the failing step logs and fix the first red stage.

### Projects

How to read: `/projects` lists every application discovered from GitHub, Bitbucket, and Jira, plus projects you add. Each card shows health, version, roadmap percent, next milestone, open bugs, and CI status.

What to do: open a project to edit features, vote on ideas, and drag local timeline bars to reschedule. Add feature can optionally create a GitHub issue or Jira ticket if your token has write access and you opt in. Descriptions are sanitized markdown.

### Roadmap

How to read: milestone bars are closed / total issues. The board groups potential, planned, in progress, and shipped, including project features.

What to do: add a local item if you do not use GitHub issues, or open Projects for the per-application board.

### Utilization

How to read: dashboard LLM tokens, estimated cost, tokens used today, daily budget if an admin set one, bot-reported usage, and GitHub rate-limit remaining.

What to do: if rate limit is low, wait; Overwatch already caches GitHub calls.

### Ask Overwatch

Ask: "Are we spending too much time on bugs?", "Is our release pipeline healthy?", "Are we on track to hit sprint goals?" The model sees a compact summary only when you send a message.

## Three key questions

- **Bugs**: open Quality. If bug ratio is rising, stop starting features and clear high-severity alerts.
- **Pipeline**: open CI/CD and Health. A red stage or falling pass rate means the release path is not healthy.
- **Sprint**: open Sprint. If progress is behind the elapsed sprint time, the goal is at risk.
