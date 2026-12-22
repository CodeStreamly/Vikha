# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Development and a team's copy never share a container, a volume or a folder.

Compose prefixes every container, network and volume with the project's name; a `container_name` or a volume's own
`name` would step out of that prefix, and so would a copy built from the working tree. The compose files are read as
written, as test_backup_service.py reads them: no YAML parser and no Docker in the checks.
"""

from __future__ import annotations

import re

import pytest
from parsing import firsts, group
from repo import ROOT

DEVELOPMENT = "apps/gantt/compose.yaml"
COPY = "deploy/compose.yaml"


def text(compose: str) -> str:
    """The compose file as written."""
    return (ROOT / compose).read_text(encoding="utf-8")


def project(compose: str) -> str:
    """The compose project's name: the top-level `name:`."""
    found = re.search(r"^name: (\S+)$", text(compose), re.MULTILINE)
    assert found is not None, f"{compose} names no project"
    return group(found)


def test_development_and_the_copy_are_two_compose_projects() -> None:
    assert (project(DEVELOPMENT), project(COPY)) == ("vikha-dev", "vikha")


@pytest.mark.parametrize("compose", [DEVELOPMENT, COPY])
def test_no_container_or_volume_steps_out_of_its_project_s_prefix(compose: str) -> None:
    written = text(compose)
    volumes = written.split("\nvolumes:\n", 1)[1].split("\n\n", 1)[0]
    assert "container_name:" not in written
    assert firsts(re.compile(r"^  [\w-]+: \{\}$", re.MULTILINE), volumes) == volumes.splitlines()


def test_the_copy_runs_a_released_image_and_builds_nothing() -> None:
    written = text(COPY)
    assert "build:" not in written
    assert "image: ghcr.io/codestreamly/vikha:${VIKHA_VERSION:?" in written


def test_development_reads_only_folders_inside_apps_gantt() -> None:
    example = (ROOT / "apps/gantt/.env.example").read_text(encoding="utf-8")
    folders = firsts(re.compile(r"^VIKHA_(?:SECRETS|TEAM|FINANCE|BACKUPS)=(.*)$", re.MULTILINE), example)
    assert folders == ["./.workspace/secrets", "./.workspace/team", "./.workspace/finance", "./.workspace/backups"]
