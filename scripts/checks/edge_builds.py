# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Which edge builds the image registry no longer needs: the choice alone, no network (`edge_cleanup.py` runs it).

An edge build (`.github/workflows/edge.yml`) is one commit's tags `edge-<commit>`, `-updater` and `-night`. GitHub
deletes a package version, one digest with every tag on it, never a tag alone; so a build goes only when its versions
carry no tag but its own. A build stays while any of these holds:

- it is among the newest N whole builds: a copy is offered only the build `edge` names (`apps/gantt/server/src/
  application/channels.ts`), and the page or the night job may hold that answer a few minutes after `edge` moved on;
- it is younger than the days given: a copy goes back to the image its `.env` names, and pulls it again when its
  machine no longer holds it or its folder is brought back from a backup; which build a copy runs, nobody here knows;
- a version of it carries any other tag (`edge`, a release's, one not known).

A tag names an index, whose platform images and proofs of origin are versions with no tag, as is the index each
platform's push made. Those go with their build only when nothing tagged outside the build holds them; any other
untagged version stays, since what it is for cannot be told. What is not understood raises `Refused`: nothing goes.
Standard library only: the workflow runs it on the runner's own python3.
"""

from __future__ import annotations

import re
from collections.abc import Collection, Iterable, Mapping
from collections.abc import Set as AbstractSet
from dataclasses import dataclass
from datetime import datetime, timedelta

from parsing import group

EDGE = "edge"
BUILD_TAG = re.compile(r"edge-([0-9a-f]{7,40})(?:-updater|-night)?")


class Refused(Exception):  # noqa: N818 - a refusal to choose, not a fault
    """The registry's answer is incomplete or not understood, so nothing may be removed."""


@dataclass(frozen=True)
class Version:
    """One version of the package: GitHub's id, the digest, the tags on it and when it was made."""

    id: int
    digest: str
    tags: tuple[str, ...]
    made: datetime


@dataclass(frozen=True)
class Keep:
    """What stays: the newest builds, every build of the last days; and the most builds one run removes."""

    newest: int
    days: int
    at_most: int


@dataclass(frozen=True)
class Build:
    """One commit's edge build: the versions its tags are on."""

    commit: str
    versions: tuple[Version, ...]

    @property
    def tags(self) -> tuple[str, ...]:
        return tuple(sorted(tag for version in self.versions for tag in version.tags))

    @property
    def made(self) -> datetime:
        return max(version.made for version in self.versions)

    @property
    def is_whole(self) -> bool:
        """Whether a copy can be offered it: edge.yml sets `edge-<commit>` last."""
        return f"{EDGE}-{self.commit}" in self.tags

    @property
    def is_alone(self) -> bool:
        """Whether its versions carry no tag but its own."""
        return all(commit_of(tag) == self.commit for tag in self.tags)


@dataclass(frozen=True)
class Removal:
    """One build to remove: its tags, and its versions in the order they go."""

    commit: str
    tags: tuple[str, ...]
    versions: tuple[Version, ...]


def commit_of(tag: str) -> str | None:
    """The commit an edge build's tag names; None for any other tag."""
    match = BUILD_TAG.fullmatch(tag)
    return None if match is None else group(match)


def complete(listed: Iterable[Version], registry_tags: Collection[str]) -> list[Version]:
    """The versions listed, each once; `Refused` when the list lacks a tag the registry itself names (read before the
    list, so a tag pushed meanwhile is only in the list), has no `edge`, or has one tag on two versions."""
    versions = list({version.id: version for version in listed}.values())
    tags = [tag for version in versions for tag in version.tags]
    if not registry_tags:
        raise Refused("the registry names no tags")
    if missing := sorted(set(registry_tags) - set(tags)):
        raise Refused(f"the list of versions does not list the tags {', '.join(missing)}")
    if EDGE not in tags:
        raise Refused(f"no version carries the tag {EDGE}")
    if twice := sorted({tag for tag in tags if tags.count(tag) > 1}):
        raise Refused(f"{', '.join(twice)} is on two versions")
    return versions


def builds(versions: Iterable[Version]) -> list[Build]:
    """The edge builds among the versions."""
    found: dict[str, list[Version]] = {}
    for version in versions:
        for commit in {commit_of(tag) for tag in version.tags} - {None}:
            found.setdefault(str(commit), []).append(version)
    return [Build(commit, tuple(own)) for commit, own in found.items()]


def chosen(versions: Iterable[Version], keep: Keep, now: datetime) -> list[Build]:
    """The builds to remove in this run, the oldest first."""
    every = builds(versions)
    whole = sorted((build.made for build in every if build.is_whole), reverse=True)
    if len(whole) <= keep.newest:
        return []
    line = min(whole[keep.newest - 1], now - timedelta(days=keep.days))
    leaving = {(build.made, build.commit): build for build in every if build.made < line and build.is_alone}
    return [leaving[age] for age in sorted(leaving)[: keep.at_most]]


def to_read(versions: Iterable[Version], leaving: Collection[Build]) -> list[Version]:
    """The versions whose manifests the plan needs: every tagged one, and the untagged ones the builds may hold."""
    if not leaving:
        return []
    last = max(build.made for build in leaving)
    return [version for version in versions if version.tags or version.made <= last]


def removals(
    versions: Collection[Version], children: Mapping[str, AbstractSet[str]], leaving: Collection[Build]
) -> list[Removal]:
    """What goes with each build; with none leaving, nothing, and no manifest is asked for. The tagged versions go
    first, so a run cut short leaves no tag over a missing image; then the untagged indexes, then the images."""
    tagged = [version for version in versions if version.tags]
    if leaving and (unread := [version.digest for version in tagged if version.digest not in children]):
        raise Refused(f"the manifest of {', '.join(unread)} was not read")
    plan: list[Removal] = []
    for build in leaving:
        own = {version.digest for version in build.versions}
        held = {child for version in tagged if version.digest not in own for child in children[version.digest]}
        free = {child for digest in own for child in children[digest]} - held
        loose = [version for version in versions if not version.tags]
        indexes = [v for v in loose if v.digest not in free and children.get(v.digest) and children[v.digest] <= free]
        images = [version for version in loose if version.digest in free]
        plan.append(Removal(build.commit, build.tags, (*build.versions, *indexes, *images)))
    return plan
