# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The image builds from what its ignore file lets in (#710): BuildKit refuses a COPY of a file that
apps/gantt/Dockerfile.dockerignore leaves out, and only a build on GitHub would say so."""

from __future__ import annotations

import re
from fnmatch import fnmatch

import pytest
from repo import ROOT

DOCKERFILE = (ROOT / "apps/gantt/Dockerfile").read_text(encoding="utf-8")
IGNORE = (ROOT / "apps/gantt/Dockerfile.dockerignore").read_text(encoding="utf-8")


def sources() -> list[str]:
    """What every COPY takes from the repository; one from another stage or image (`--from`) takes nothing there."""
    text = re.sub(r"\\\n", " ", DOCKERFILE)
    copies = [line.split()[1:] for line in text.splitlines() if line.startswith(("COPY ", "ADD "))]
    return sorted({path for words in copies if not words[0].startswith("--from=") for path in words[:-1]})


def is_let_in(path: str) -> bool:
    """Whether the ignore file leaves this path in the context: the last line that names it or a folder above decides."""
    parts = path.split("/")
    above = ["/".join(parts[:count]) for count in range(1, len(parts) + 1)]
    let_in = True
    for line in IGNORE.splitlines():
        pattern = line.lstrip("!").rstrip("/").removeprefix("**/")
        if line and not line.startswith("#") and any(fnmatch(each, pattern) for each in above):
            let_in = line.startswith("!")
    return let_in


def test_the_dockerfile_s_sources_are_read() -> None:
    assert {"package.json", "apps/gantt/web", "deploy/install.sh", "deploy/.env.example"} <= set(sources())


@pytest.mark.parametrize("path", sources())
def test_every_file_the_image_copies_is_there_and_let_in_by_the_ignore_file(path: str) -> None:
    assert ((ROOT / path).exists(), is_let_in(path)) == (True, True)


@pytest.mark.parametrize("path", ["README.md", "deploy/README.md", "apps/gantt/.env", "apps/gantt/server/test"])
def test_what_no_line_lets_in_stays_out(path: str) -> None:
    assert not is_let_in(path)
