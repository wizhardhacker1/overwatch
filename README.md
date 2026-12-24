# Overwatch

Overwatch is the ops command center for GitHub projects, product health, CI, security alerts, and registered AI bots.

The GitHub repository was renamed from `wizhardhacker1/jarvis-dashboard` to `wizhardhacker1/overwatch`.

## Quick start

1. Install Docker.
2. Run `./overwatch-setup.sh` (or `powershell -File .\overwatch-setup.ps1` on Windows).
3. Open `http://localhost:3000`, sign in with the admin user in `.env`, then finish the setup wizard.

![Sign in](docs/screenshots/login.png)

![Setup wizard](docs/screenshots/wizard.png)

![Overview with sample data](docs/screenshots/overview.png)

![Pipeline view](docs/screenshots/pipeline.png)

![Roadmap view](docs/screenshots/roadmap.png)

The setup script creates `.env` with a CSPRNG `OVERWATCH_ENCRYPTION_KEY` and other secrets, sets mode `600`, and never overwrites an existing key. Running it again is safe.

Generate a key yourself with:

```bash
openssl rand -base64 48
```

If `OVERWATCH_ENCRYPTION_KEY` is missing, the app refuses to start.

If `OVERWATCH_ADMIN_USER` / `OVERWATCH_ADMIN_PASSWORD` are unset, first start writes a one-time setup token to the data volume file `setup-token`. Open `/setup` and paste that token. The full token is not written to logs.

## Auth

Username and password, not GitHub OAuth. Passwords are bcrypt cost 12. Sessions are server-side, HttpOnly, SameSite=Strict cookies. State-changing routes check CSRF. Login failures lock out with backoff. Admins create and disable users. Each user stores their own GitHub token and optional LLM key, encrypted with AES-256-GCM. After save, the UI shows only the last 4 characters.

## GitHub token

Use a fine-grained read-only token:

- Contents: Read
- Metadata: Read
- Pull requests: Read
- Actions: Read
- Dependabot alerts: Read

The wizard **Test Connection** button checks the token and lists a few repositories.

## Chat

The assistant is called only when a user sends a message. xAI is the default provider. Keys stay on the server.

## Docker

```bash
./overwatch-setup.sh
```

Healthcheck: `GET /api/health`. Data lives in the `overwatch-data` volume.

## Tests

```bash
npm ci
npm test
```
