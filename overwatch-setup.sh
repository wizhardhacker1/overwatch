#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
ENV_FILE="${OVERWATCH_ENV_FILE:-$ROOT/.env}"
MIN_FREE_GB="${OVERWATCH_SETUP_MIN_FREE_GB:-4}"
DOCKER_BIN="${OVERWATCH_DOCKER_BIN:-docker}"
COMPOSE_CMD=()
DOCKER_ROOT=""
PASSWORD_ENTERED=0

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

die() {
  echo "$1" >&2
  exit 1
}

os_id() {
  if [[ -f /etc/os-release ]]; then
    # shellcheck disable=SC1091
    . /etc/os-release
    printf '%s' "${ID:-linux}"
    return 0
  fi
  uname -s | tr '[:upper:]' '[:lower:]'
}

compose_install_help() {
  local id
  id="$(os_id)"
  echo "Docker Compose v2 is required. Install it, then run this script again."
  case "$id" in
    debian|ubuntu|kali|linuxmint|pop)
      echo "Debian/Ubuntu/Kali: sudo apt-get update && sudo apt-get install -y docker-compose-plugin"
      echo "If that package is unavailable: sudo apt-get install -y docker-compose"
      ;;
    fedora|rhel|centos|rocky|almalinux)
      echo "Fedora/RHEL: sudo dnf install -y docker-compose-plugin"
      ;;
    arch|manjaro)
      echo "Arch: sudo pacman -S docker-compose"
      ;;
    darwin)
      echo "macOS: install Docker Desktop, which includes Compose v2."
      ;;
    *)
      echo "Linux: install the Docker Compose v2 plugin (docker-compose-plugin) or the docker-compose v2 binary."
      echo "macOS/Windows: install Docker Desktop."
      ;;
  esac
}

compose_major() {
  local text="$1"
  local version
  version="$(printf '%s' "$text" | grep -Eo '[0-9]+\.[0-9]+(\.[0-9]+)?' | head -n 1 || true)"
  if [[ -z "$version" ]]; then
    printf '0'
    return 0
  fi
  printf '%s' "${version%%.*}"
}

docker_info() {
  "$DOCKER_BIN" info "$@"
}

check_git() {
  if ! command -v git >/dev/null 2>&1; then
    die "git is required. Install git, then run this script again."
  fi
}

check_docker() {
  if ! command -v "$DOCKER_BIN" >/dev/null 2>&1; then
    die "Docker is required. Install Docker, then run this script again."
  fi

  local err
  if err="$(docker_info 2>&1)"; then
    DOCKER_ROOT="$(docker_info --format '{{.DockerRootDir}}' 2>/dev/null || true)"
    return 0
  fi

  if printf '%s' "$err" | grep -qiE 'permission denied|dial unix .*docker.sock'; then
    die "Docker is installed, but this user cannot reach the daemon.
Add your user to the docker group, then log out and back in:
  sudo usermod -aG docker \"\$USER\"
Or run the setup script with sudo:
  sudo ./overwatch-setup.sh"
  fi

  die "Docker is installed, but the daemon is not reachable. Start Docker, then run this script again.
$err"
}

detect_compose() {
  local plugin_out standalone_out major

  if plugin_out="$("$DOCKER_BIN" compose version 2>/dev/null)"; then
    major="$(compose_major "$plugin_out")"
    if [[ "$major" -ge 2 ]]; then
      COMPOSE_CMD=("$DOCKER_BIN" compose)
      return 0
    fi
    die "Docker Compose plugin is version ${major}, but Overwatch needs Compose v2 or newer."
  fi

  if command -v docker-compose >/dev/null 2>&1; then
    standalone_out="$(docker-compose version 2>/dev/null || docker-compose --version 2>/dev/null || true)"
    major="$(compose_major "$standalone_out")"
    if [[ "$major" -ge 2 ]]; then
      COMPOSE_CMD=(docker-compose)
      return 0
    fi
    die "Found docker-compose v${major}, which is Compose v1 and is not supported. Install Compose v2.
$(compose_install_help)"
  fi

  compose_install_help >&2
  exit 1
}

check_disk() {
  local root avail_kb avail_gb
  root="${DOCKER_ROOT:-/var/lib/docker}"
  if [[ ! -d "$root" ]]; then
    root="/"
  fi
  avail_kb="$(df -Pk "$root" | awk 'NR==2 {print $4}')"
  avail_gb=$((avail_kb / 1024 / 1024))
  if [[ "$avail_gb" -lt "$MIN_FREE_GB" ]]; then
    die "Only ${avail_gb} GB free on Docker data root ${root}. Overwatch needs about ${MIN_FREE_GB} GB for the image build.
Free space, then retry:
  docker system prune -af
  docker builder prune -af
ENOSPC during npm ci usually means the Docker disk is full."
  fi
  if [[ "$avail_gb" -lt $((MIN_FREE_GB + 2)) ]]; then
    echo "Warning: ${avail_gb} GB free on ${root}. A Docker build can fail with ENOSPC if the disk fills."
  fi
}

preflight() {
  check_git
  check_docker
  detect_compose
  check_disk
}

prompt_hidden() {
  local label="$1"
  local value=""
  printf '%s' "$label" >&2
  IFS= read -r -s value || true
  printf '\n' >&2
  printf '%s' "$value"
}

interactive_setup() {
  if [[ "${OVERWATCH_SETUP_NONINTERACTIVE:-}" == "1" || ! -t 0 ]]; then
    return 0
  fi
  local username password confirm
  printf 'Admin username [admin]: ' >&2
  IFS= read -r username || true
  username="${username:-admin}"
  password="$(prompt_hidden 'Admin password (min 12 chars): ')"
  confirm="$(prompt_hidden 'Confirm admin password: ')"
  if [[ "$password" != "$confirm" ]]; then
    die "Passwords did not match."
  fi
  if [[ "${#password}" -lt 12 ]]; then
    die "Admin password must be at least 12 characters."
  fi
  if ! grep -q "^OVERWATCH_ADMIN_USER=" "$ENV_FILE"; then
    ensure_var OVERWATCH_ADMIN_USER "$username"
  fi
  if ! grep -q "^OVERWATCH_ADMIN_PASSWORD=" "$ENV_FILE"; then
    ensure_var OVERWATCH_ADMIN_PASSWORD "$password"
    PASSWORD_ENTERED=1
  fi
  printf 'Optional xAI API key (leave blank to skip): ' >&2
  local llm
  llm="$(prompt_hidden '')"
  if [[ -n "$llm" ]]; then
    ensure_var XAI_API_KEY "$llm"
  fi
  printf 'Optional GitHub token (leave blank to skip): ' >&2
  local gh
  gh="$(prompt_hidden '')"
  if [[ -n "$gh" ]]; then
    ensure_var GITHUB_TOKEN "$gh"
  fi
}

write_env() {
  umask 077
  touch "$ENV_FILE"
  chmod 600 "$ENV_FILE"

  ensure_var OVERWATCH_ENCRYPTION_KEY "$(rand)"
  ensure_var SESSION_SECRET "$(rand)"
  ensure_var ENROLLMENT_SECRET "$(rand)"
  interactive_setup
  ensure_var OVERWATCH_ADMIN_USER "admin"
  if ! grep -q "^OVERWATCH_ADMIN_PASSWORD=" "$ENV_FILE"; then
    ensure_var OVERWATCH_ADMIN_PASSWORD "$(rand)"
    echo "Wrote a generated admin password to $ENV_FILE"
  fi
  ensure_var APP_NAME "Overwatch"
  ensure_var ASSISTANT_NAME "Overwatch"
  ensure_var OVERWATCH_DATA_DIR "/data"

  chmod 600 "$ENV_FILE"
}

if [[ "${OVERWATCH_SETUP_SKIP_COMPOSE:-}" != "1" ]]; then
  preflight
fi

write_env

if [[ "${OVERWATCH_SETUP_SKIP_COMPOSE:-}" == "1" ]]; then
  echo "Secrets are ready in $ENV_FILE"
  exit 0
fi

if [[ "${OVERWATCH_SETUP_PREFLIGHT_ONLY:-}" == "1" ]]; then
  echo "Compose command: ${COMPOSE_CMD[*]}"
  exit 0
fi

"${COMPOSE_CMD[@]}" --env-file "$ENV_FILE" up --build -d
admin_user="$(grep '^OVERWATCH_ADMIN_USER=' "$ENV_FILE" | cut -d= -f2-)"
echo "Overwatch is starting on http://localhost:3000"
echo "Admin username: ${admin_user}"
if [[ "${PASSWORD_ENTERED:-}" == "1" ]]; then
  echo "Admin password: the password you just entered. It is stored in $ENV_FILE."
else
  echo "Admin password is stored in $ENV_FILE. It is not printed here."
fi
