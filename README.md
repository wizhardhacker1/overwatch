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

- Docker and Docker Compose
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

```bash
openssl rand -base64 48
```

## Troubleshooting

- **App refuses to start**: set `OVERWATCH_ENCRYPTION_KEY`.
- **Login fails**: check `.env` and wait if the account is locked after repeated failures.
- **Sample data**: the signed-in user has not saved a GitHub token.
- **Chat disabled**: save an LLM key in the wizard or Settings.
- **Probe rejected**: use a public `https` URL, not localhost or a private IP.

## Security model

Username/password auth, bcrypt cost 12, server-side sessions, CSRF on mutations, per-user encrypted credentials, SSRF allowlists for Jira/Bitbucket and probe URLs, and signed bot webhooks. See the admin guide for key handling.

## Tests

```bash
npm ci
npm test
```
