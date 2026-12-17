# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Invented upgrade files (`deploy/upgrades/<version>.json`) for the tests of the files, the notes and upgrade.sh."""

from __future__ import annotations

import json
from pathlib import Path

from parsing import Json


def make_step(**changes: Json) -> dict[str, Json]:
    """A sql step that renames the invented migration 0001_acme, with the given changes."""
    step: dict[str, Json] = {
        "id": "rename-acme",
        "runs": "sql",
        "what": "Rename the recorded migration 0001_acme to 20270101000000_acme.",
        "applies_if": "SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '0001_acme')",
        "do": "UPDATE schema_migrations SET version = '20270101000000_acme' WHERE version = '0001_acme'",
        "verify": "SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '20270101000000_acme')",
        "undo": "UPDATE schema_migrations SET version = '0001_acme' WHERE version = '20270101000000_acme'",
    }
    return step | changes


def make_release(**changes: Json) -> dict[str, Json]:
    """A valid upgrade file of the invented release 1.2.0: one step, one post check, with the given changes."""
    check: Json = {"id": "acme-named", "runs": "shell", "what": "Check the file.", "check": "test -f .env"}
    document: dict[str, Json] = {
        "version": "1.2.0",
        "breaking": True,
        "min_from": "1.0.0",
        "stop": False,
        "summary": "Acme moved.",
        "steps": [make_step()],
        "replace": {"files": ["compose.yaml"], "updater": True},
        "post_checks": [check],
        "rollback": ["Run the `undo` of each step that ran, the last one first."],
    }
    return document | changes


def manifest_of(*releases: dict[str, Json]) -> str:
    """An `upgrade-manifest.json`'s text holding the releases."""
    document: Json = {"releases": list(releases)}
    return json.dumps(document)


def write_files(folder: Path, *releases: dict[str, Json]) -> Path:
    """The releases written into the folder as upgrade files, each named after its version."""
    folder.mkdir(parents=True, exist_ok=True)
    for document in releases:
        (folder / f"{document['version']}.json").write_text(json.dumps(document))
    return folder
