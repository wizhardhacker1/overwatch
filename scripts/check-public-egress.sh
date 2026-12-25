#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROJECT="${OVERWATCH_COMPOSE_PROJECT:-overwatch-public}"
COMPOSE=(docker compose -p "$PROJECT" --env-file "$ROOT/.env" -f "$ROOT/docker-compose.yml" -f "$ROOT/docker-compose.public.yml")

app_id="$("${COMPOSE[@]}" ps -q overwatch)"
if [[ -z "$app_id" ]]; then
  echo "public mode app container is not running" >&2
  exit 1
fi

published="$(docker inspect -f '{{json .NetworkSettings.Ports}}' "$app_id")"
if [[ "$published" != *"\"3000/tcp\":null"* && "$published" != *'"3000/tcp":null'* ]]; then
  echo "port 3000 is published: $published" >&2
  exit 1
fi

"${COMPOSE[@]}" exec -T overwatch /usr/bin/node -e '
const dns = require("node:dns").promises;
(async () => {
  const github = await dns.lookup("api.github.com");
  if (!github?.address) throw new Error("api.github.com did not resolve");
  const response = await fetch("https://api.github.com", { method: "HEAD" });
  if (!response.ok && response.status !== 401 && response.status !== 403) {
    throw new Error("api.github.com was unreachable: " + response.status);
  }
  console.log("egress_ok", github.address, response.status);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
'

outside="ow-egress-outside-$$"
docker network create "$outside" >/dev/null
cleanup() {
  docker network rm "$outside" >/dev/null 2>&1 || true
}
trap cleanup EXIT

app_ip="$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}' "$app_id")"
reachable=0
for ip in $app_ip; do
  if docker run --rm --network "$outside" curlimages/curl:8.12.1 -sS -m 3 -o /dev/null "http://${ip}:3000/api/health"; then
    reachable=1
    echo "port 3000 was reachable from another network at ${ip}" >&2
  fi
done
if [[ "$reachable" == "1" ]]; then
  exit 1
fi
echo "port_3000_isolated"
