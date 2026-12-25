# Overwatch

![Overwatch logo](public/logo.svg)

Overwatch is an all-in-one software delivery dashboard for engineering managers, Scrum Masters, and DevOps. It puts DORA metrics, code quality, sprint progress, pipeline health, and system probes in one view so teams can see bottlenecks before a release slips.

It is built to answer:

- Are we spending too much time on bugs?
- Is our release pipeline healthy?
- Are we on track to hit sprint goals?

![Sign in](docs/screenshots/login.png)

![Overview](docs/screenshots/overview.png)

![Pipeline](docs/screenshots/pipeline.png)

![Roadmap](docs/screenshots/roadmap.png)

![Delivery](docs/screenshots/delivery.png)

![Quality](docs/screenshots/quality.png)

![Sprint](docs/screenshots/sprint.png)

![Health](docs/screenshots/health.png)

![Projects](docs/screenshots/projects.png)

![Project](docs/screenshots/project.png)

## Feature tour

- **Overview**: pipeline health and delivery speed, with trend, target color, and delta vs the prior period
- **Projects**: discovered and manual applications, with a per-project feature board, timeline, and ideas backlog
- **Delivery**: DORA and PR cycle time
- **Quality**: coverage, alerts, bug ratio, PR size, review coverage
- **Sprint**: Jira when connected, otherwise GitHub milestones
- **Health**: pipeline pass rate, URL probes, incidents
- **CI/CD**: stage-by-stage pipeline telemetry
- **Roadmap**: milestones, board, Gantt, local items, linked to Projects
- **Ask Overwatch**: token-lean chat over cached summaries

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

## Run on a cloud VM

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

Then reach the app with `ssh -L 3000:127.0.0.1:3000 <user>@<vm>` and open `http://localhost:3000`.

```bash
openssl rand -base64 48
```

## Troubleshooting

- **App refuses to start**: set `OVERWATCH_ENCRYPTION_KEY`.
- **Login fails**: check `.env` and wait if the account is locked after repeated failures.
- **Can't log in after rerunning setup**: the first admin password lives in the database, not only in `.env`. Rerun `./overwatch-setup.sh`, choose Update for the admin password, and use the username printed at the end. If the stack is already running, reset it with `./overwatch-setup.sh --reset-admin` or `docker compose exec overwatch /usr/bin/node scripts/reset-admin.mjs`. To copy `OVERWATCH_ADMIN_PASSWORD` into the database on the next start, set `OVERWATCH_ADMIN_SYNC=1` for that start only.
- **Sample data**: the signed-in user has not saved a GitHub token.
- **Chat disabled**: save an LLM key in the wizard or Settings.
- **Probe rejected**: use a public `https` URL, not localhost or a private IP.
- **`unknown flag: --env-file`**: Docker Compose v2 is missing, so `docker compose` is parsed as a `docker` flag. Install Compose v2, then rerun `./overwatch-setup.sh`.
  - Debian/Ubuntu/Kali: `sudo apt-get install -y docker-compose-plugin` or `sudo apt-get install -y docker-compose`
  - Fedora/RHEL: `sudo dnf install -y docker-compose-plugin`
  - Arch: `sudo pacman -S docker-compose`
  - macOS/Windows: install Docker Desktop
- **ENOSPC / no space left on device** during `npm ci` or `docker compose up --build`: free about 4 GB on Docker's data root, then prune unused images: `docker system prune -af` and `docker builder prune -af`.
- **Private-repo clone fails**: run `gh auth login`, or clone with a token: `git clone https://<token>@github.com/wizhardhacker1/overwatch.git`.
- **Docker permission denied**: `sudo usermod -aG docker "$USER"`, then log out and back in, or run `sudo ./overwatch-setup.sh`.

## Security model

Username/password auth, Argon2id for new passwords and bcrypt verification for existing hashes, server-side sessions, CSRF on mutations, per-user encrypted credentials, SSRF allowlists for Jira/Bitbucket and probe URLs, and signed bot webhooks. See the admin guide for key handling.

## Tests

```bash
npm ci
npm test
```
