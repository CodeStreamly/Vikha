#!/usr/bin/env bash
# The production image starts and answers (stage `image`): build apps/gantt/Dockerfile, run it as it ships, on a free
# port of 127.0.0.1, against a throwaway PostgreSQL and the invented team of the tests, then wait for GET /health to
# answer 200 with the version in version.txt. Everything it starts (the containers, their network, the team folder)
# is removed at the end, green or red; the image is tagged vikha:image-check, never the running app's vikha:local.
#
# The app's tests run on the checkout's .venv; only this stage runs the code as the image holds it, with its own
# command (no compose mounts, no watchfiles). A module the server imports that the image lacks fails it: the server
# dies at start and /health never answers (the crash of 9 Dec 2026). On a failure the server's log is printed.
#
#   bash scripts/checks/image.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "${ROOT}"

IMAGE="vikha:image-check"
NAME="vikha-image-check-$$"
TEAM="$(mktemp -d)"
WAIT_SECONDS=90

# shellcheck disable=SC2329 # invoked by the EXIT trap below
cleanup() {
  docker rm -f "${NAME}" "${NAME}-db" >/dev/null 2>&1 || true
  docker network rm "${NAME}" >/dev/null 2>&1 || true
  rm -rf "${TEAM}"
}
trap cleanup EXIT

expected="$(tr -d '[:space:]' < version.txt)"
port="$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')"
password="$(python3 -c 'import secrets; print(secrets.token_hex(16))')"
cp apps/gantt/tests/fixtures/config.toml "${TEAM}/config.toml"
chmod 755 "${TEAM}"
chmod 644 "${TEAM}/config.toml"

echo "image: building apps/gantt/Dockerfile as ${IMAGE}"
docker build --quiet --file apps/gantt/Dockerfile --tag "${IMAGE}" . >/dev/null

docker network create "${NAME}" >/dev/null
docker run --detach --name "${NAME}-db" --network "${NAME}" \
  --env POSTGRES_PASSWORD="${password}" postgres:17 >/dev/null
for _ in $(seq "${WAIT_SECONDS}"); do
  if docker exec "${NAME}-db" pg_isready --quiet --username postgres --host 127.0.0.1; then break; fi
  sleep 1
done

docker run --detach --name "${NAME}" --network "${NAME}" --publish "127.0.0.1:${port}:8080" \
  --env DATABASE_URL="postgresql://postgres:${password}@${NAME}-db:5432/postgres" \
  --env TEAM_FILE=/team/config.toml \
  --volume "${TEAM}:/team:ro" \
  "${IMAGE}" >/dev/null

echo "image: waiting for http://127.0.0.1:${port}/health (version ${expected})"
for _ in $(seq "${WAIT_SECONDS}"); do
  running="$(docker inspect --format '{{.State.Running}}' "${NAME}")"
  if [[ "${running}" != "true" ]]; then
    echo "image: the server stopped before it answered" >&2
    break
  fi
  health="$(curl --silent --fail --max-time 2 "http://127.0.0.1:${port}/health" || true)"
  version="$(printf '%s' "${health}" | python3 -c 'import json, sys; print(json.load(sys.stdin).get("version", ""))' 2>/dev/null || true)"
  if [[ -n "${version}" ]]; then
    if [[ "${version}" == "${expected}" ]]; then
      echo "image: /health answered 200 with version ${version}"
      exit 0
    fi
    echo "image: /health answered version ${version}, version.txt says ${expected}" >&2
    break
  fi
  sleep 1
done

echo "image: no healthy answer; the server's log:" >&2
docker logs "${NAME}" 2>&1 | tail -40 >&2
exit 1
