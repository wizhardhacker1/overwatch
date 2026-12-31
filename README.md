# Overwatch

![Overwatch logo](public/logo.svg)

Overwatch is a software delivery command center for engineering managers, Scrum Masters, and DevOps. It puts DORA metrics, code quality, sprint progress, pipeline health, repository attention, and a GitHub Actions control plane in one view.

It is built to answer:

- Are we spending too much time on bugs?
- Is our release pipeline healthy?
- Are we on track to hit sprint goals?
- Which repositories need attention right now, and why?

## SpaceX flight-console UI

The signed-in shell uses a full-width top header with a 48px Overwatch emblem, `OVERWATCH`, and `MISSION CONTROL`. The right side of that header shows `SYSTEMS NOMINAL`, or a `#FF2E43` `ATTENTION REQUIRED` pill when a repository is `at_risk` or `needs_attention`, plus `TELEMETRY LIVE` and `Refresh now`. The sidebar starts below the header with Collapse and the Command, Delivery, Fleet, and System sections.

Chrome stays monochrome:

| Token | Hex | Use |
| --- | --- | --- |
| Sensational Black | `#0F1112` | Page background and plot wells |
| Frost Black | `#181C1F` | Header, sidebar, cards |
| Heather Black | `#22272B` | Hairline borders, gridlines, hover |
| Full White | `#FFFFFF` | Text, ticks, primary buttons |

Telemetry traces, progress bars, and live status indicators use luminous plot colors only: green `#22FF66`, red `#FF2E43`, amber `#FFB800`, magenta `#D926FF`, and cyan `#2EA8FF` as a comparison trace inside multi-line plots.

![Sign in](docs/screenshots/login.png)

![Overview](docs/screenshots/overview.png)

![CI/CD control plane](docs/screenshots/pipeline.png)

![CI/CD templates](docs/screenshots/ci-templates.png)

![Project analysis](docs/screenshots/project.png)

![Roadmap](docs/screenshots/roadmap.png)

![Project roadmap](docs/screenshots/project-roadmap.png)

![Delivery](docs/screenshots/delivery.png)

![Quality](docs/screenshots/quality.png)

![Sprint](docs/screenshots/sprint.png)

![Health](docs/screenshots/health.png)

![Projects](docs/screenshots/projects.png)

## Feature tour

- **Overview**: Attention & Issues panel with explicit `healthReasons`, open GitHub issues (pull requests excluded), last-sync time, pipeline health, delivery speed, and telemetry plots. `Refresh now` clears the signed-in user's GitHub snapshot and ETag cache, then reloads live state.
- **Repo health**: open pull-request counts ignore closed and merged PRs. `needs_attention` uses the latest completed default-branch CI result, open alerts, stale open PRs, and open issues. Every flagged repo lists the exact reasons.
- **Caching**: GitHub reads use a short TTL (`GITHUB_CACHE_TTL_MS`, default 90s, clamped to 60–120s) and per-user ETag revalidation.
- **Projects**: discovered and manual applications, per-project feature board, timeline, and ideas backlog. **Analyze project** runs only on click, inspects repository metadata, languages, tree, manifests, workflows, and README, caches the JSON result per user by commit SHA, and never spends tokens automatically. Suggested features can be added to that project's roadmap.
- **Delivery**: DORA and PR cycle time
- **Quality**: coverage, alerts, bug ratio, PR size, review coverage
- **Sprint**: Jira when connected, otherwise GitHub milestones
- **Health**: pipeline pass rate, URL probes, incidents
- **CI/CD control plane** (`/ci`):
  - Overview: DORA, stage bottlenecks, capability matrix, pass-rate and duration traces, run history
  - Templates: reusable workflow library, matrix/cache builder, copy/download, and on-click pull-request creation
  - Runners: fleet status and ephemeral runner snippets
  - Rollouts: canary/blue-green policies, verification thresholds, Argo Rollouts manifests, rollback dispatch
  - GitOps: Argo CD / Flux target registry and drift sync log
  - Gates: staging/production windows, approver checks, promotion request and approve/reject
  - Security: OIDC workload-identity generators, shift-left scan tracking, SBOM/SLSA notes
  - Assist: on-click YAML draft and failure troubleshooting
  - Flaky-test quarantine and interactive debugging (`act` replay, ephemeral debug workflow)
- **Roadmap**: one Roadmap nav link, per-project roadmaps, board, and Gantt
- **Ask Overwatch**: token-lean chat over cached summaries. Chat runs only when you send a message.

Guides: [User guide](docs/USER_GUIDE.md), [Admin guide](docs/ADMIN_GUIDE.md), [Metrics](docs/METRICS.md).

## Requirements

- Docker, Docker Compose v2, and git
- About 4 GB free on Docker's data root
- Optional: GitHub, Bitbucket, Jira, and LLM credentials created by each user

## 5-minute quick start

1. Install Docker.
2. From the repo root:

```bash
./overwatch-setup.sh
```

On Windows:

```powershell
powershell -File .\overwatch-setup.ps1
```

3. Open `http://localhost:3000`, sign in with `OVERWATCH_ADMIN_USER` and `OVERWATCH_ADMIN_PASSWORD` from `.env`, then finish the wizard.

The setup script creates `.env` with a CSPRNG encryption key, sets mode `600`, and never overwrites an existing key.

Local setup publishes port 3000 on the machine. Use this mode for a laptop or a private host.

## Deployment modes

| Mode | Command | Access |
| --- | --- | --- |
| Local | `./overwatch-setup.sh` | `http://localhost:3000` |
| SSH tunnel | `./overwatch-setup.sh --tunnel` | `ssh -L 3000:127.0.0.1:3000 <user>@<vm>` then `http://localhost:3000` |
| Public HTTPS | `./overwatch-setup.sh --public` | Caddy on ports 80/443; port 3000 stays unpublished |

Public HTTPS is opt-in. On the VM, from the repo root:

```bash
./overwatch-setup.sh --public
```

Setup asks for a domain. Leave it blank to use `<external-ip>.sslip.io` after reading the Google Cloud metadata server. You can also pass `--domain=overwatch.example.com` and an optional `--allowlist=203.0.113.10/32,198.51.100.0/24`.

Open only HTTP and HTTPS. Keep port 3000 closed.

```bash
gcloud compute firewall-rules create overwatch-https \
  --allow tcp:80,tcp:443 \
  --source-ranges 203.0.113.10/32,198.51.100.0/24 \
  --target-tags overwatch
```

Use your own source ranges. `0.0.0.0/0` allows the whole internet. Tag the VM with `overwatch`, or drop `--target-tags` if every VM in the project should receive the rule. Do not create a firewall rule for `tcp:3000`.

Then open `https://<domain>` and sign in.

To switch back to tunnel-only access:

```bash
./overwatch-setup.sh --tunnel
gcloud compute firewall-rules delete overwatch-https
```

## VM update

```bash
cd ~/overwatch && git pull && ./overwatch-setup.sh --public
```

Use `--tunnel` or no flag if that is the mode already running. The setup script does not overwrite an existing encryption key.

## Troubleshooting

- **App refuses to start**: set `OVERWATCH_ENCRYPTION_KEY`.
- **Login fails**: check `.env` and wait if the account is locked after repeated failures.
- **Lost authenticator**: use a recovery code, ask an admin to reset MFA on **Users**, or run `docker compose exec -T overwatch /usr/bin/node scripts/reset-mfa.mjs <username>`.
- **Can't log in after rerunning setup**: the first admin password lives in the database, not only in `.env`. Rerun `./overwatch-setup.sh`, choose Update for the admin password, and use the username printed at the end. If the stack is already running, reset it with `./overwatch-setup.sh --reset-admin` or `docker compose exec overwatch /usr/bin/node scripts/reset-admin.mjs`. To copy `OVERWATCH_ADMIN_PASSWORD` into the database on the next start, set `OVERWATCH_ADMIN_SYNC=1` for that start only.
- **Sample data**: the signed-in user has not saved a GitHub token.
- **Chat disabled**: save an LLM key in the wizard or Settings.
- **Probe rejected**: use a public `https` URL, not localhost or a private IP.
- **`unknown flag: --env-file`**: Docker Compose v2 is missing, so `docker compose` is parsed as a `docker` flag. Install Compose v2, then rerun `./overwatch-setup.sh`.
  - Debian/Ubuntu/Kali: `sudo apt-get install -y docker-compose-plugin` or `sudo apt-get install -y docker-compose`
  - Fedora/RHEL: `sudo dnf install -y docker-compose-plugin`
  - Arch: `sudo pacman -S docker-compose`
  - macOS/Windows: install Docker Desktop
- **ENOSPC / no space left on device** during `npm ci` or `docker compose up --build`: free about 4 GB on Docker's data root, then prune unused images with `docker system prune -af` and `docker builder prune -af`. Do not pass `--volumes`; that deletes the Overwatch data volume.
- **Private-repo clone fails**: run `gh auth login`, or clone with a token: `git clone https://<token>@github.com/wizhardhacker1/overwatch.git`.
- **Docker permission denied**: `sudo usermod -aG docker "$USER"`, then log out and back in, or run `sudo ./overwatch-setup.sh`.

## Authenticator MFA

MFA is optional per user and off by default. Existing accounts keep signing in with username and password until they enroll.

1. Sign in, open **Profile**, and choose **Enable authenticator**.
2. Scan the QR code with Google Authenticator, Microsoft Authenticator, Authy, or 1Password, or type the manual key. The QR code is generated on this server.
3. Enter one valid 6-digit code to confirm. Save the 10 recovery codes; they are shown once. Each recovery code works once. **Regenerate recovery codes** replaces the unused set.
4. After MFA is on, sign-in asks for the password first, then a current authenticator code or a recovery code.
5. **Disable MFA** needs the current password and a valid code.

An admin can reset another user's MFA on **Users**. That action is audit-logged. **Settings → Require MFA** can force enrollment for every user; the default is off.

On **Users**, an admin can also reset a password (temporary password shown once; the user must change it at next login) or delete a user after typing that username. Admins cannot delete themselves or the last admin.

If the owner is locked out, reset MFA from the host without rebuilding the image after the updated `scripts/` directory is present:

```bash
docker compose exec -T overwatch /usr/bin/node scripts/reset-mfa.mjs admin
```

Or:

```bash
./overwatch-setup.sh --reset-mfa
./overwatch-setup.sh --reset-mfa=alice
```

## Coverage

The Code Quality card shows `not_configured` until a coverage report is uploaded.

1. Sign in, open **Agents** or the wizard, and register a bot. Copy the bot ID from the card and save the webhook secret when it is shown.
2. In the GitHub repo, set secrets `OVERWATCH_URL`, `OVERWATCH_USER`, `OVERWATCH_BOT_ID`, and `OVERWATCH_BOT_SECRET`.
3. On push to `main`, CI runs `scripts/upload-coverage.mjs`. Missing secrets skip the upload and do not fail the job.

Other repos can upload a percent the same way:

```bash
# pytest-cov
coverage json -o coverage.json
python - <<'PY'
import json
print(json.load(open("coverage.json"))["totals"]["percent_covered"])
PY
node scripts/upload-coverage.mjs --percent 81.5 --repo owner/name
```

`scripts/upload-coverage.mjs` uses Node built-ins only. It reads Vitest/Istanbul `coverage-summary.json` `total.lines.pct`, or an explicit `--percent`.

## Security model

- Username/password auth. New passwords use Argon2id; existing bcrypt hashes still verify. Optional TOTP MFA (RFC 6238) with encrypted secrets, hashed recovery codes, replay protection, and the existing login lockout.
- Server-side sessions and CSRF checks on mutations.
- Per-user GitHub, Bitbucket, Jira, LLM, and TOTP secrets encrypted with AES-256-GCM.
- SSRF allowlists for Jira, Bitbucket, and probe URLs. Signed bot webhooks.
- Production image: Chainguard/Wolfi Node runtime, non-root UID 65532.
- CI runs `npm audit`, osv-scanner, Semgrep, and Trivy with a zero-finding gate, then emits a CycloneDX SBOM and SLSA provenance attestation.

See the admin guide for key handling.

## Tests

```bash
npm ci
npm test
```
