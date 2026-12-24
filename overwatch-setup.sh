#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
ENV_FILE="${OVERWATCH_ENV_FILE:-$ROOT/.env}"

rand() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -base64 48 | tr -d '\n'
  else
    node -e "process.stdout.write(require('crypto').randomBytes(48).toString('base64'))"
  fi
}

ensure_var() {
  local key="$1"
  local value="$2"
  if [[ -f "$ENV_FILE" ]] && grep -q "^${key}=" "$ENV_FILE"; then
    return 0
  fi
  printf '%s=%s\n' "$key" "$value" >> "$ENV_FILE"
}

umask 077
touch "$ENV_FILE"
chmod 600 "$ENV_FILE"

ensure_var OVERWATCH_ENCRYPTION_KEY "$(rand)"
ensure_var SESSION_SECRET "$(rand)"
ensure_var ENROLLMENT_SECRET "$(rand)"
ensure_var OVERWATCH_ADMIN_USER "admin"
if ! grep -q "^OVERWATCH_ADMIN_PASSWORD=" "$ENV_FILE"; then
  ensure_var OVERWATCH_ADMIN_PASSWORD "$(rand)"
  echo "Wrote a generated admin password to $ENV_FILE"
fi
ensure_var APP_NAME "Overwatch"
ensure_var ASSISTANT_NAME "Overwatch"
ensure_var OVERWATCH_DATA_DIR "/data"

chmod 600 "$ENV_FILE"

if [[ "${OVERWATCH_SETUP_SKIP_COMPOSE:-}" == "1" ]]; then
  echo "Secrets are ready in $ENV_FILE"
  exit 0
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is required. Install Docker, then run this script again."
  exit 1
fi

docker compose --env-file "$ENV_FILE" up --build -d
echo "Overwatch is starting on http://localhost:3000"
