# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Edge builds as edge.yml leaves them in the registry, for the clean-up's tests: per image (the server, the updater)
the index its tags name, and untagged, the platform's image, its proof of origin and the index that push made over both.
One platform stands for the two."""

from __future__ import annotations

import json
from collections.abc import Mapping
from collections.abc import Set as AbstractSet
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from edge_builds import Version
from parsing import Json

NOW = datetime(2026, 12, 22, 3, 0, tzinfo=UTC)
OLD = 45  # days: past the thirty a build is kept


@dataclass(frozen=True)
class Shelf:
    """The package's versions and what each one's manifest holds."""

    versions: list[Version]
    children: dict[str, AbstractSet[str]]


def make_shelf(days: Mapping[str, int]) -> Shelf:
    """A registry with one edge build per commit, made so many days ago; `edge` is on the newest."""
    newest = min((ago, commit) for commit, ago in days.items())[1]
    versions: list[Version] = []
    children: dict[str, AbstractSet[str]] = {}
    for commit, ago in days.items():
        made = NOW - timedelta(days=ago)
        server = (f"edge-{commit}", f"edge-{commit}-night", *(["edge"] if commit == newest else []))
        for image, tags in (("server", server), ("updater", (f"edge-{commit}-updater",))):
            name = f"{commit}-{image}"
            held = {f"{name}-amd64", f"{name}-proof"}
            pushed = made - timedelta(minutes=5)
            for digest, own, holds, at in (
                (name, tags, held, made),
                (f"{name}-amd64-push", (), held, pushed),
                (f"{name}-amd64", (), set[str](), pushed),
                (f"{name}-proof", (), set[str](), pushed),
            ):
                versions.append(Version(len(versions) + 1, digest, own, at))
                children[digest] = holds
    return Shelf(versions, children)


def listing(versions: list[Version]) -> str:
    """The versions as `gh api --paginate --slurp` prints them: an array of pages, ten versions on each."""
    rows: list[Json] = [
        {
            "id": version.id,
            "name": version.digest,
            "created_at": version.made.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "metadata": {"package_type": "container", "container": {"tags": list(version.tags)}},
        }
        for version in versions
    ]
    pages: Json = [rows[start : start + 10] for start in range(0, len(rows), 10)]
    return json.dumps(pages)
