#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# What the checks that run the production image share (image.sh, from_stable.sh): what a run needs, the image built, a
# throwaway PostgreSQL, and the wait until the server answers. Sourced from the repository's root with the word each
# line it says begins with, never run; the caller removes what it started.
CHECK="$1"
WAIT_SECONDS=90

# Sets what a run needs: the version and the commit of the checkout, a free port and a password.
# shellcheck disable=SC2034 # read by the scripts that source this file
prepare_run() {
  expected="$(tr -d '[:space:]' < version.txt)"
  build="${VIKHA_BUILD:-$(git rev-parse --short HEAD)}"
  port="$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')"
  password="$(python3 -c 'import secrets; print(secrets.token_hex(16))')"
}

# apps/gantt/Dockerfile built under this tag as this version and commit; fails when its version label says another.
build_image() {
  local tag="$1" version="$2" build="$3" label
  echo "${CHECK}: building apps/gantt/Dockerfile as ${tag} (${version}+${build})"
  docker build --quiet --file apps/gantt/Dockerfile --tag "${tag}" \
    --build-arg VIKHA_BUILD="${build}" --build-arg VIKHA_VERSION="${version}" . >/dev/null
  label="$(docker inspect --format '{{index .Config.Labels "org.opencontainers.image.version"}}' "${tag}")"
  if [[ "${label}" != "${version}+${build}" ]]; then
    echo "${CHECK}: the version label is ${label}, not ${version}+${build}" >&2
    return 1
  fi
}

# A throwaway PostgreSQL in this container on this network, its superuser's password given, once it takes connections.
start_database() {
  local container="$1" network="$2" password="$3"
  docker run --detach --name "${container}" --network "${network}" \
    --env POSTGRES_PASSWORD="${password}" postgres:17 >/dev/null
  for _ in $(seq "${WAIT_SECONDS}"); do
    if docker exec "${container}" pg_isready --quiet --username postgres --host 127.0.0.1; then return; fi
    sleep 1
  done
  echo "${CHECK}: PostgreSQL took no connection in ${WAIT_SECONDS} seconds" >&2
  return 1
}

# Waits until the server in this container answers GET /health on the port with this version, and with this commit when
# one is given; fails with the end of the server's log when it stops, answers as another build or stays silent.
wait_for_health() {
  local container="$1" port="$2" version="$3" build="${4:-}" running health answered
  echo "${CHECK}: waiting for http://127.0.0.1:${port}/health (version ${version}${build:+, build ${build}})"
  for _ in $(seq "${WAIT_SECONDS}"); do
    running="$(docker inspect --format '{{.State.Running}}' "${container}")"
    if [[ "${running}" != "true" ]]; then
      echo "${CHECK}: the server stopped before it answered" >&2
      break
    fi
    health="$(curl --silent --fail --max-time 2 "http://127.0.0.1:${port}/health" || true)"
    answered="$(printf '%s' "${health}" | python3 -c 'import json, sys; h = json.load(sys.stdin); print(h.get("version", "") + "+" + h.get("build", ""))' 2>/dev/null || true)"
    if [[ -n "${answered}" ]]; then
      if [[ "${answered}" == "${version}+${build:-${answered#*+}}" ]]; then
        echo "${CHECK}: /health answered 200 with version ${version} and build ${answered#*+}"
        return
      fi
      echo "${CHECK}: /health answered ${answered}, not ${version}${build:++${build}}" >&2
      break
    fi
    sleep 1
  done
  echo "${CHECK}: no healthy answer; the server's log:" >&2
  docker logs "${container}" 2>&1 | tail -40 >&2 || true
  return 1
}
