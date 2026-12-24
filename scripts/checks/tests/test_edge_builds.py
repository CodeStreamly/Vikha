# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Which edge builds the registry's clean-up removes, and every version it must leave alone."""

from __future__ import annotations

from collections.abc import Set as AbstractSet
from dataclasses import replace
from datetime import timedelta

import pytest
from edge_builds import Keep, Refused, Version, chosen, complete, removals, to_read
from registry_data import NOW, OLD, Shelf, make_shelf

KEEP = Keep(newest=2, days=30, at_most=10)


def removed(shelf: Shelf, keep: Keep = KEEP) -> dict[str, list[str]]:
    """The digests the plan removes, by build, in the order they go."""
    plan = removals(shelf.versions, shelf.children, chosen(shelf.versions, keep, NOW))
    return {gone.commit: [version.digest for version in gone.versions] for gone in plan}


def test_an_edge_build_past_the_newest_and_the_days_goes_with_its_three_tags() -> None:
    """AC1: only the build older than both limits goes, its tagged versions first, then what only they held."""
    shelf = make_shelf({"aaaaaaa": OLD, "bbbbbbb": 3, "ccccccc": 2, "ddddddd": 1})
    plan = removals(shelf.versions, shelf.children, chosen(shelf.versions, KEEP, NOW))
    assert [gone.tags for gone in plan] == [("edge-aaaaaaa", "edge-aaaaaaa-night", "edge-aaaaaaa-updater")]
    assert removed(shelf) == {
        "aaaaaaa": [
            "aaaaaaa-server",
            "aaaaaaa-updater",
            "aaaaaaa-server-amd64-push",
            "aaaaaaa-updater-amd64-push",
            "aaaaaaa-server-amd64",
            "aaaaaaa-server-proof",
            "aaaaaaa-updater-amd64",
            "aaaaaaa-updater-proof",
        ]
    }


@pytest.mark.parametrize(
    ("days", "gone"),
    [
        ({"aaaaaaa": 90, "bbbbbbb": 80}, []),  # the newest two stay, however old
        ({"aaaaaaa": 90, "bbbbbbb": 80, "ccccccc": 70}, ["aaaaaaa"]),
        ({"aaaaaaa": 29, "bbbbbbb": 2, "ccccccc": 1}, []),  # past the newest two, but a copy may still run it
        ({"aaaaaaa": 30, "bbbbbbb": 2, "ccccccc": 1}, []),  # the thirtieth day itself still counts
        ({"aaaaaaa": 31, "bbbbbbb": 2, "ccccccc": 1}, ["aaaaaaa"]),
    ],
)
def test_a_build_goes_only_when_both_the_newest_and_the_days_let_it(days: dict[str, int], gone: list[str]) -> None:
    """AC1."""
    assert list(removed(make_shelf(days))) == gone


def test_a_run_takes_the_oldest_builds_first_and_no_more_than_its_limit() -> None:
    """AC1."""
    shelf = make_shelf({"ccccccc": 70, "aaaaaaa": 90, "bbbbbbb": 80, "ddddddd": 2, "eeeeeee": 1})
    assert list(removed(shelf, replace(KEEP, at_most=2))) == ["aaaaaaa", "bbbbbbb"]


def test_a_build_with_no_server_tag_does_not_push_a_whole_one_out() -> None:
    """AC1: a run cancelled after the updater's tag leaves half a build, which no copy is offered."""
    shelf = make_shelf({"aaaaaaa": 90, "bbbbbbb": 80, "ccccccc": 70})
    half = [replace(v, tags=()) if v.digest == "ccccccc-server" else v for v in shelf.versions]
    shelf = Shelf(half, shelf.children)
    assert list(removed(shelf)) == []


@pytest.mark.parametrize(
    "tag", ["edge", "1.4.0", "1.4.0-updater", "1.4.0-night", "latest", "edge-next", "edge-aaaaaaa\n"]
)
def test_a_build_that_shares_a_version_with_any_other_tag_stays_whole(tag: str) -> None:
    """AC2: deleting a version takes all its tags, so one tag that is not the build's own keeps the build."""
    shelf = make_shelf({"aaaaaaa": OLD, "bbbbbbb": 2, "ccccccc": 1})
    shared = [replace(v, tags=(*v.tags, tag)) if v.digest == "aaaaaaa-server" else v for v in shelf.versions]
    assert removed(Shelf(shared, shelf.children)) == {}


def test_releases_and_versions_nobody_can_place_are_never_in_the_plan() -> None:
    """AC2: an old release, and an old untagged version no removed build held, stay."""
    shelf = make_shelf({"aaaaaaa": OLD, "bbbbbbb": 2, "ccccccc": 1})
    long_ago = NOW - timedelta(days=400)
    extra = [
        Version(901, "release", ("1.4.0", "1.4.0-night", "latest"), long_ago),
        Version(902, "release-updater", ("1.4.0-updater",), long_ago),
        Version(903, "release-amd64", (), long_ago),
        Version(904, "stray", (), long_ago),
    ]
    children: dict[str, AbstractSet[str]] = {
        "release": {"release-amd64"},
        "release-updater": {"release-amd64"},
        "release-amd64": set[str](),
        "stray": set[str](),
    }
    gone = removed(Shelf([*shelf.versions, *extra], shelf.children | children))
    assert set(gone["aaaaaaa"]) & {"release", "release-updater", "release-amd64", "stray"} == set()
    assert len(gone["aaaaaaa"]) == 8


def test_a_platforms_image_a_kept_tag_also_holds_stays() -> None:
    """AC2: a release built of the same platform image keeps it, and the untagged index over it."""
    shelf = make_shelf({"aaaaaaa": OLD, "bbbbbbb": 2, "ccccccc": 1})
    release = Version(901, "release", ("1.4.0",), NOW)
    held: dict[str, AbstractSet[str]] = {**shelf.children, "release": {"aaaaaaa-server-amd64"}}
    gone = removed(Shelf([*shelf.versions, release], held))["aaaaaaa"]
    assert "aaaaaaa-server-amd64" not in gone
    assert "aaaaaaa-server-amd64-push" not in gone
    assert "aaaaaaa-server-proof" in gone


def test_a_kept_version_whose_manifest_was_not_read_stops_the_plan() -> None:
    """AC2: what a kept tag holds is known before anything goes."""
    shelf = make_shelf({"aaaaaaa": OLD, "bbbbbbb": 2, "ccccccc": 1})
    children = {digest: held for digest, held in shelf.children.items() if digest != "ccccccc-server"}
    with pytest.raises(Refused, match="ccccccc-server was not read"):
        removed(Shelf(shelf.versions, children))


def test_with_no_build_to_go_nothing_is_planned_and_no_manifest_is_asked_for() -> None:
    """AC1: every build is among the newest or of the last days, and such a run reads no manifest."""
    shelf = make_shelf({"aaaaaaa": 3, "bbbbbbb": 2, "ccccccc": 1})
    assert removals(shelf.versions, {}, chosen(shelf.versions, KEEP, NOW)) == []


def test_the_manifests_read_are_every_tagged_one_and_the_untagged_as_old_as_the_plan() -> None:
    shelf = make_shelf({"aaaaaaa": OLD, "bbbbbbb": 2, "ccccccc": 1})
    read = {v.digest for v in to_read(shelf.versions, chosen(shelf.versions, KEEP, NOW))}
    assert read == {v.digest for v in shelf.versions if v.tags or v.digest.startswith("aaaaaaa")}
    assert to_read(shelf.versions, []) == []


@pytest.mark.parametrize(
    ("tags", "why"),
    [
        ({"edge", "2.0.0"}, "does not list the tags 2.0.0"),
        (set[str](), "names no tags"),
    ],
)
def test_a_list_that_lacks_a_tag_the_registry_names_is_refused(tags: set[str], why: str) -> None:
    """AC2: a page lost from the list could hide what a release needs."""
    shelf = make_shelf({"aaaaaaa": 1})
    with pytest.raises(Refused, match=why):
        complete(shelf.versions, tags)


def test_a_list_without_edge_or_with_a_tag_twice_is_refused() -> None:
    """AC2."""
    shelf = make_shelf({"aaaaaaa": 1})
    untagged = [replace(v, tags=()) for v in shelf.versions]
    with pytest.raises(Refused, match="no version carries the tag edge"):
        complete([*untagged, Version(998, "release", ("1.4.0",), NOW)], {"1.4.0"})
    twice = [*shelf.versions, Version(999, "other", ("edge",), NOW)]
    with pytest.raises(Refused, match="edge is on two versions"):
        complete(twice, {"edge"})


def test_a_version_listed_on_two_pages_counts_once() -> None:
    """A version pushed while the pages are read moves the last one of a page onto the next."""
    shelf = make_shelf({"aaaaaaa": 1})
    assert complete([*shelf.versions, shelf.versions[0]], {"edge"}) == shelf.versions
