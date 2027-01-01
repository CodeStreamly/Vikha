# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A `docker` for the tests of from_stable.sh that keeps what was made and what was taken away, in the folder STUB_HAS:
an empty file for each thing there, as `container vikha-db`, `volume vikha-data`, `network vikha` or `image postgres:17`.

A server of the image built here stops at once when `<STUB_HAS>/../refuses` is there, whose text is its log. A database
answers each statement with the line of `<STUB_HAS>/../says` that follows the statement's own, `t` when none does;
`ERROR` there is a statement it cannot run.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

HAS = Path(os.environ["STUB_HAS"])
VERSION, BUILD = os.environ["STUB_VERSION"], os.environ["STUB_BUILD"]


def put(kind: str, name: str) -> None:
    """The thing is there from now on."""
    (HAS / f"{kind} {name.replace('/', '|')}").touch()


def take(kind: str, names: list[str]) -> int:
    """These are there no more; 1 when one was not, as Docker answers."""
    found = [HAS / f"{kind} {name.replace('/', '|')}" for name in names if not name.startswith("-")]
    missing = [one for one in found if not one.exists()]
    for one in found:
        one.unlink(missing_ok=True)
    return 1 if missing else 0


def run(asked: list[str]) -> int:
    """A container started, with its named volume."""
    put("container", asked[asked.index("--name") + 1])
    if "--volume" in asked:
        put("volume", asked[asked.index("--volume") + 1].split(":")[0])
    (HAS.parent / "serving").write_text(asked[-1])
    return 0


def refusal() -> str | None:
    """What the server built here says before it stops; None when it starts."""
    log, serving = HAS.parent / "refuses", HAS.parent / "serving"
    is_new = serving.exists() and serving.read_text().startswith("vikha:")
    return log.read_text() if log.exists() and is_new else None


def inspect(asked: list[str]) -> int:
    """Whether the server runs, or the version an image says it is."""
    running = "false" if refusal() else "true"
    print(running if "{{.State.Running}}" in asked else f"{VERSION}+{BUILD}")
    return 0


def execute(asked: list[str]) -> int:
    """A command in the database's container: a statement is answered, the count of its rows among them."""
    statement = asked[-1]
    if "information_schema" in statement:
        print((HAS.parent / "rows").read_text(), end="")
    elif "-c" in asked:
        said = (HAS.parent / "says").read_text().splitlines()
        answer = said[said.index(statement) + 1] if statement in said else "t"
        print(answer, file=sys.stderr if answer == "ERROR" else sys.stdout)
        return 1 if answer == "ERROR" else 0
    return 0


def brought(asked: list[str]) -> int:
    """An image built or downloaded."""
    put("image", asked[asked.index("--tag") + 1] if "--tag" in asked else asked[-1])
    return 0


def thing(asked: list[str]) -> int:
    """A network, a volume or an image made, looked for or taken away."""
    kind, verb, *names = asked
    if verb == "create":
        put(kind, names[0])
    elif verb == "inspect":
        return 0 if (HAS / f"{kind} {names[0].replace('/', '|')}").exists() else 1
    return take(kind, names) if verb == "rm" else 0


def removed(asked: list[str]) -> int:
    """Containers taken away."""
    return take("container", asked[1:])


def said(_: list[str]) -> int:
    """The log of the server."""
    print(refusal() or "listening")
    return 0


MAKING = {"run": run, "build": brought, "pull": brought}
THINGS = {"network": thing, "volume": thing, "image": thing, "rm": removed}
CALLS = {**MAKING, **THINGS, "inspect": inspect, "logs": said, "exec": execute}


if __name__ == "__main__":
    with Path(os.environ["STUB_LOG"]).open("a") as log:
        log.write(f"docker {' '.join(sys.argv[1:])}\n")
    sys.exit(CALLS[sys.argv[1]](sys.argv[1:]) if sys.argv[1] in CALLS else 0)
