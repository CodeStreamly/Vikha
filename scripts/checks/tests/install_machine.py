# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A machine made of fakes for the tests of deploy/install-vikha.sh: docker, curl and the browser answer from files in
`<tmp_path>` and log every call; the release is the real bundle of this tree (scripts/bundle.sh), at version 1.6.0, and
the script run is the one that release carries."""

from __future__ import annotations

import os
import subprocess
import tarfile
import time
from pathlib import Path

from repo import ROOT
from shellstubs import calls, install

SCRIPT = ROOT / "deploy/install-vikha.sh"
VERSION = "1.6.0"
SITE = "https://github.com/codestreamly/vikha/releases"
BUNDLE = f"{SITE}/download/vikha-v{VERSION}/vikha-deploy-{VERSION}.tar.gz"
STOP_DUMP = "gantt-2026-12-25-120000-stop.dump"
DOCKER = r"""#!/bin/sh
printf 'docker %s\n' "$*" >> "$STUB_LOG"
setting() { sed -n "s/^$1=//p" .env | tail -n 1; }
case "$*" in
  "$STUB_FAILS"*) echo "docker: $STUB_FAILS failed" >&2; exit 1 ;;
  "ps --all "*) cat "$STUB_MACHINE/containers" ;;
  "volume ls "*) cat "$STUB_MACHINE/volumes" ;;
  "compose up"*) printf 'up in %s as %s\n' "$(pwd -P)" "$(setting COMPOSE_PROJECT_NAME)" >> "$STUB_LOG"
    read -r typed && printf 'typed %s\n' "$typed" >> "$STUB_LOG"
    { setting VIKHA_PORT; setting VIKHA_DOMAIN; } > "$STUB_MACHINE/up" ;;
  "compose stop") printf 'stop in %s as %s\n' "$(pwd -P)" "$COMPOSE_PROJECT_NAME" >> "$STUB_LOG"
    [ -z "$STUB_DUMP" ] || echo last > "backups/$STUB_DUMP" ;;
  "compose port gantt 8080") echo "127.0.0.1:$(setting VIKHA_PORT)" ;;
  "inspect "*) d="$(sed -n 2p "$STUB_MACHINE/up")"; echo "$d,*.$d" ;;
  "compose ps "*) echo container ;;
esac
"""
CURL = r"""#!/bin/sh
printf 'curl %s\n' "$*" >> "$STUB_LOG"
out=/dev/stdout
for last in "$@"; do if [ "$before" = -o ]; then out="$last"; fi; before="$last"; done
case "$last" in
  https://github.com/codestreamly/vikha/releases/latest/download/install-vikha.sh)
    [ -n "$STUB_LATEST" ] || exit 22; cp "$STUB_MACHINE/out/install-vikha.sh" "$out" ;;
  "$STUB_BUNDLE") cp "$STUB_MACHINE/out/${last##*/}" "$out" ;;
  https://github.com/*) exit 22 ;;
  http://127.0.0.1:*/health) port="${last#http://127.0.0.1:}"
    [ "$(sed -n 1p "$STUB_MACHINE/up")" = "${port%/health}" ] && echo '{"status":"ok"}' ;;
  http://127.0.0.1:*/) port="${last#http://127.0.0.1:}"; grep -qx "${port%/}" "$STUB_MACHINE/ports" || exit 7
    exit "$STUB_ANSWER" ;;
  https://*/health) [ -n "$STUB_ORBSTACK" ] || exit 6
    [ "$STUB_ORBSTACK" = another ] && echo '<html>another page</html>' && exit 0
    [ "https://$(sed -n 2p "$STUB_MACHINE/up")/health" = "$last" ] && echo '{"status":"ok"}' ;;
esac
"""
LOGS = '#!/bin/sh\nprintf "%s %s\\n" "${0##*/}" "$*" >> "$STUB_LOG"\n'


class Machine:
    """One machine: what its Docker holds, which ports are taken, and the install command run on it."""

    def __init__(self, tmp_path: Path) -> None:
        self.path = tmp_path
        self.home = tmp_path / "home"
        self.home.mkdir()
        self.temporary = tmp_path / "temporary"
        self.temporary.mkdir()
        self.folder = self.home / "vikha"
        for name in ["containers", "volumes", "ports", "up"]:
            (tmp_path / name).write_text("")
        bundle = ["bash", str(ROOT / "scripts/bundle.sh"), VERSION, str(tmp_path / "out")]
        subprocess.run(bundle, check=True, capture_output=True)
        self.script = tmp_path / "out/install-vikha.sh"
        names = dict.fromkeys(["open", "xdg-open", "sleep"], LOGS)
        uname = '#!/bin/sh\necho "$STUB_SYSTEM"\n'
        self.env = os.environ | install(tmp_path, {"docker": DOCKER, "curl": CURL, "uname": uname} | names)
        self.env |= {"HOME": str(self.home), "TMPDIR": str(self.temporary), "STUB_MACHINE": str(tmp_path)}
        self.env |= {"STUB_FAILS": "nothing", "STUB_SYSTEM": "Darwin", "STUB_ORBSTACK": "yes"}
        self.env |= {"STUB_BUNDLE": BUNDLE, "STUB_LATEST": "yes", "STUB_DUMP": STOP_DUMP, "STUB_ANSWER": "0"}

    def holds(self, name: str, *lines: str) -> None:
        """The lines Docker or the machine answers with: `containers`, `volumes` or `ports`."""
        (self.path / name).write_text("".join(f"{line}\n" for line in lines))

    def holds_copy(self, folder: Path | str, project: str, address: str) -> None:
        """One container of a copy that runs, as `docker ps` prints it for the script."""
        self.holds("containers", f"running|{project}|{address},*.{address}|{folder}|{project}-gantt-1")

    def run(self, *args: str) -> subprocess.CompletedProcess[str]:
        """The install command with its options, its keyboard a pipe that nobody types into."""
        call = ["/bin/bash", str(self.script), *args]
        return subprocess.run(
            call, cwd=self.home, env=self.env, capture_output=True, text=True, check=False, input="typed\n", timeout=60
        )

    def calls(self, start: str) -> list[str]:
        """Every logged call that starts so, in order."""
        return [line for line in calls(self.path) if line.startswith(start)]

    def is_left_running(self) -> bool:
        """No copy was asked to stop."""
        return self.calls("docker compose stop") == []

    def fake(self, name: str, text: str) -> None:
        """One more command that answers as given, before the machine's own."""
        install(self.path, {name: f"#!/bin/sh\n{text}\n"})

    def rebundle(self, changed: str, mode: int | None = None) -> None:
        """The release's bundle without one of its files, or with that file in this mode."""
        bundle = self.path / "out" / BUNDLE.rsplit("/", 1)[1]
        with tarfile.open(bundle) as packed:
            packed.extractall(self.path / "unpacked", filter="data")
        if mode is None:
            (self.path / "unpacked" / changed).unlink()

        def moded(entry: tarfile.TarInfo) -> tarfile.TarInfo:
            if mode is not None and entry.name.endswith(changed):
                entry.mode = mode
            return entry

        with tarfile.open(bundle, "w:gz") as packed:
            packed.add(self.path / "unpacked", arcname=".", filter=moded)

    def opened(self) -> list[str]:
        """The browser's calls; it is started beside the script, so one is waited for."""
        for _ in range(100):
            found = self.calls("open ") + self.calls("xdg-open ")
            if found:
                return found
            time.sleep(0.05)
        return []

    def env_lines(self) -> list[str]:
        """The settings of the default folder's .env that a person or the script may name."""
        named = ("VIKHA_DOMAIN=", "VIKHA_PORT=", "COMPOSE_PROJECT_NAME=")
        return [line for line in (self.folder / ".env").read_text().splitlines() if line.startswith(named)]

    def is_untouched(self) -> bool:
        """Nothing made on the disk, nothing asked of Docker but what it holds, nothing left in the temporary folder."""
        asked = [line for line in self.calls("docker ") if "ps --all" not in line and "volume ls" not in line]
        made = list(self.home.iterdir()) + list(self.temporary.iterdir())
        return made == [] and asked in ([], ["docker compose version"])
