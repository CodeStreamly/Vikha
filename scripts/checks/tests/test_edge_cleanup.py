# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The registry's clean-up: listing by default, removing only when told, and nothing at all on an answer in doubt.

The registry is a fake that forgets what is deleted; its answers have the shapes GitHub's REST reference (`List package
versions for a package owned by an organization`) and the OCI distribution API give."""

from __future__ import annotations

import re
import subprocess
from dataclasses import dataclass, field, replace

import edge_cleanup
import pytest
from edge_builds import Keep, Refused
from edge_cleanup import Answer, Registry, clean
from registry_data import NOW, OLD, Shelf, listing, make_shelf
from repo import ROOT

KEEP = Keep(newest=2, days=30, at_most=10)
WORKFLOW = ROOT / ".github" / "workflows" / "edge-cleanup.yml"


@dataclass
class FakeRegistry:
    """GitHub's package and its registry in memory."""

    shelf: Shelf
    refuses: set[int] = field(default_factory=set)
    answers: dict[str, Answer] = field(default_factory=dict)
    listed: str | None = None
    tokens: int = 0

    def gh(self, args: list[str]) -> subprocess.CompletedProcess[str]:
        """`gh api`: the versions, a hundred a page, or one deleted."""
        if "DELETE" not in args:
            return subprocess.CompletedProcess(args, 0, self.listed or listing(self.shelf.versions), "")
        gone = int(args[-1].rsplit("/", 1)[1])
        if gone in self.refuses:
            return subprocess.CompletedProcess(args, 1, "", "gh: Forbidden (HTTP 403)")
        self.shelf.versions[:] = [version for version in self.shelf.versions if version.id != gone]
        return subprocess.CompletedProcess(args, 0, "", "")

    def get(self, path: str, token: str) -> Answer:
        """A read of the registry; a token serves until the next is given."""
        if path in self.answers:
            return self.answers[path]
        if path.startswith("/token"):
            self.tokens += 1
            return Answer(200, f'{{"token": "t{self.tokens}"}}')
        if token != f"t{self.tokens}":
            return Answer(401, "")
        if "/tags/list" in path:
            tags = [f'"{tag}"' for version in self.shelf.versions for tag in version.tags]
            return Answer(200, f'{{"tags": [{", ".join(tags)}]}}')
        held = sorted(self.shelf.children[path.rsplit("/", 1)[1]])
        entries = ", ".join(f'{{"digest": "{digest}"}}' for digest in held)
        return Answer(200, f'{{"manifests": [{entries}]}}' if held else '{"config": {"digest": "c"}}')

    def tags(self) -> set[str]:
        return {tag for version in self.shelf.versions for tag in version.tags}

    def registry(self, *, deletes: bool = False) -> Registry:
        return Registry(self.gh, self.get, pause=lambda _seconds: None, deletes=deletes)


def three_builds() -> FakeRegistry:
    return FakeRegistry(make_shelf({"aaaaaaa": OLD, "bbbbbbb": 2, "ccccccc": 1}))


def refusal(fake: FakeRegistry) -> tuple[str, int]:
    """Why a run told to remove refused, and how many versions are still there."""
    with pytest.raises(Refused) as refused:
        clean(fake.registry(deletes=True), KEEP, NOW)
    return str(refused.value), len(fake.shelf.versions)


def test_a_run_that_only_lists_names_every_tag_and_removes_nothing(capsys: pytest.CaptureFixture[str]) -> None:
    """AC3."""
    fake = three_builds()
    assert clean(fake.registry(), KEEP, NOW) == 0
    assert len(fake.shelf.versions) == 24
    assert capsys.readouterr().out.splitlines() == [
        "would remove edge-aaaaaaa, edge-aaaaaaa-night",
        "would remove edge-aaaaaaa-updater",
        "edge build aaaaaaa: 8 versions would go",
        "1 edge build would go; the newest 2 and every one of the last 30 days stay",
    ]


def test_a_run_with_no_build_old_enough_removes_nothing_and_ends_well(capsys: pytest.CaptureFixture[str]) -> None:
    """AC1: every build is of the last days, as in the first month of the registry."""
    fake = FakeRegistry(make_shelf({"aaaaaaa": 3, "bbbbbbb": 2, "ccccccc": 1}))
    assert clean(fake.registry(deletes=True), KEEP, NOW) == 0
    assert len(fake.shelf.versions) == 24
    said = capsys.readouterr()
    assert said.out.splitlines() == ["0 edge builds removed; the newest 2 and every one of the last 30 days stay"]
    assert said.err == ""


def test_a_run_told_to_remove_takes_the_old_builds_tags_and_names_them(capsys: pytest.CaptureFixture[str]) -> None:
    """AC1, AC3."""
    fake = three_builds()
    assert clean(fake.registry(deletes=True), KEEP, NOW) == 0
    kept = {f"edge-{commit}{mark}" for commit in ("bbbbbbb", "ccccccc") for mark in ("", "-night", "-updater")}
    assert fake.tags() == {"edge", *kept}
    assert len(fake.shelf.versions) == 16
    assert capsys.readouterr().out.splitlines() == [
        "removed edge-aaaaaaa, edge-aaaaaaa-night",
        "removed edge-aaaaaaa-updater",
        "edge build aaaaaaa: 8 versions removed",
        "1 edge build removed; the newest 2 and every one of the last 30 days stay",
    ]


def test_a_refused_delete_leaves_the_rest_of_its_build_and_fails_the_run(capsys: pytest.CaptureFixture[str]) -> None:
    """AC3: the log names only what went; the next build is still taken."""
    fake = FakeRegistry(make_shelf({"aaaaaaa": 90, "ddddddd": 80, "bbbbbbb": 2, "ccccccc": 1}))
    fake.refuses = {5}  # the first build's updater
    assert clean(fake.registry(deletes=True), KEEP, NOW) == 1
    said = capsys.readouterr()
    assert [line for line in said.out.splitlines() if line.startswith("removed")] == [
        "removed edge-aaaaaaa, edge-aaaaaaa-night",
        "removed edge-ddddddd, edge-ddddddd-night",
        "removed edge-ddddddd-updater",
    ]
    assert "edge build aaaaaaa: stopped at version 5 (edge-aaaaaaa-updater): gh: Forbidden (HTTP 403)" in said.err
    assert "edge-aaaaaaa-updater" in fake.tags()
    assert {v.digest for v in fake.shelf.versions if v.digest.startswith("aaaaaaa-updater-")} == {
        "aaaaaaa-updater-amd64",
        "aaaaaaa-updater-amd64-push",
        "aaaaaaa-updater-proof",
    }


@pytest.mark.parametrize(
    ("listed", "why"),
    [
        ("[[", "not JSON"),
        ('{"message": "Not Found"}', "not pages of versions"),
        ('[{"message": "Not Found"}]', "not pages of versions"),
        ('[[{"id": 1}]]', "a version reads as none"),
        ('[[{"id": 1, "name": "d", "created_at": "2026-12-01T00:00:00Z", "metadata": {}}]]', "a version reads as none"),
        (
            '[[{"id": 1, "name": "d", "created_at": "2026-12-01T00:00:00Z", "metadata": {"container": {"tags": [7]}}}]]',
            "a version reads as none",
        ),
        ("[[]]", "does not list the tags"),
    ],
)
def test_a_list_that_does_not_read_removes_nothing(listed: str, why: str) -> None:
    """AC2."""
    fake = three_builds()
    fake.listed = listed
    said, left = refusal(fake)
    assert (why in said, left) == (True, 24)


REPOSITORY = "/v2/codestreamly/vikha"


@pytest.mark.parametrize(
    ("path", "answer", "why"),
    [
        (f"{REPOSITORY}/manifests/ccccccc-server", Answer(404, ""), "HTTP 404"),
        (f"{REPOSITORY}/manifests/ccccccc-server", Answer(200, "{}"), "neither an index nor an image"),
        (f"{REPOSITORY}/manifests/ccccccc-server", Answer(200, '{"manifests": [{}]}'), "an entry with no digest"),
        (f"{REPOSITORY}/manifests/ccccccc-server", Answer(200, "<html>"), "not JSON"),
        (f"{REPOSITORY}/tags/list?n=1000", Answer(200, '{"tags": null}'), "the tags do not read"),
        (f"{REPOSITORY}/tags/list?n=1000", Answer(429, ""), "HTTP 429"),
        ("/token?scope=repository:codestreamly/vikha:pull&service=ghcr.io", Answer(200, "{}"), "gave no token"),
    ],
)
def test_a_registry_answer_in_doubt_removes_nothing(path: str, answer: Answer, why: str) -> None:
    """AC2: a kept image that cannot be read could hold what an old build holds."""
    fake = three_builds()
    fake.answers[path] = answer
    said, left = refusal(fake)
    assert (why in said, left) == (True, 24)


def test_a_failed_call_of_the_list_removes_nothing() -> None:
    """AC2: gh ends with an error when any page of the list fails."""
    fake = three_builds()
    failed = subprocess.CompletedProcess(["gh"], 1, listing(fake.shelf.versions), "gh: HTTP 502")
    with pytest.raises(Refused, match="gh: HTTP 502"):
        clean(replace(fake.registry(deletes=True), gh=lambda _args: failed), KEEP, NOW)
    assert len(fake.shelf.versions) == 24


def test_every_page_of_the_registrys_tags_is_read() -> None:
    """AC2: a tag on the second page that the list lacks stops the run."""
    fake = three_builds()
    second = f"{REPOSITORY}/tags/list?last=edge&n=1000"
    fake.answers[f"{REPOSITORY}/tags/list?n=1000"] = Answer(200, '{"tags": ["edge"]}', f'<{second}>; rel="next"')
    fake.answers[second] = Answer(200, '{"tags": ["1.4.0"]}')
    with pytest.raises(Refused, match=re.escape("does not list the tags 1.4.0")):
        clean(fake.registry(deletes=True), KEEP, NOW)


def test_a_token_that_ran_out_is_asked_again() -> None:
    fake = three_builds()
    registry = fake.registry()
    assert registry.children("ccccccc-server") == {"ccccccc-server-amd64", "ccccccc-server-proof"}
    fake.tokens += 1  # the token in hand is no longer the registry's
    assert registry.children("ccccccc-server-amd64") == set()


def test_a_registry_that_only_lists_refuses_to_delete() -> None:
    """AC2."""
    fake = three_builds()
    with pytest.raises(Refused, match="this run only lists"):
        fake.registry().delete(fake.shelf.versions[0])
    assert len(fake.shelf.versions) == 24


class FakeConnection:
    """An HTTPS connection that answers with what it was asked."""

    def __init__(self, host: str, timeout: int) -> None:
        self.asked = f"{host} {timeout}"
        self.status = 200

    def request(self, method: str, path: str, headers: dict[str, str]) -> None:
        self.asked += f" {method} {path} {headers.get('Authorization')} {headers['Accept'].split(',')[0]}"

    def getresponse(self) -> FakeConnection:
        return self

    def read(self) -> bytes:
        return self.asked.encode()

    def getheader(self, name: str, default: str) -> str:
        return f"{name}{default}"

    def close(self) -> None:
        self.asked = "closed"


def test_the_registry_is_read_over_https_as_a_copy_reads_it(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(edge_cleanup, "HTTPSConnection", FakeConnection)
    index = "application/vnd.oci.image.index.v1+json"
    assert edge_cleanup.read("/token?x", "") == Answer(200, "ghcr.io 30 GET /token?x None application/json", "Link")
    assert edge_cleanup.read("/v2/a/manifests/b", "t").text == f"ghcr.io 30 GET /v2/a/manifests/b Bearer t {index}"


@pytest.mark.parametrize(
    "argv", [[], ["list"], ["purge", "50", "30", "30"], ["remove", "0", "30", "30"], ["remove", "50", "-1", "30"]]
)
def test_a_command_not_understood_says_how_to_call_it(argv: list[str], capsys: pytest.CaptureFixture[str]) -> None:
    """AC2: no word but `remove` removes, and never with nothing kept."""
    assert edge_cleanup.main(argv) == 2
    assert "edge_cleanup.py list|remove <newest> <days> <at most>" in capsys.readouterr().err


@pytest.mark.parametrize(("word", "left"), [("list", 24), ("remove", 16)])
def test_the_command_removes_only_on_the_word_remove(word: str, left: int, monkeypatch: pytest.MonkeyPatch) -> None:
    fake = three_builds()
    monkeypatch.setattr(edge_cleanup, "live", fake.registry)
    monkeypatch.setattr(edge_cleanup, "now", lambda: NOW)
    assert edge_cleanup.main([word, "2", "30", "10"]) == 0
    assert len(fake.shelf.versions) == left


def test_the_command_says_why_it_removed_nothing(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    fake = three_builds()
    fake.listed = "[[]]"
    monkeypatch.setattr(edge_cleanup, "live", fake.registry)
    assert edge_cleanup.main(["remove", "2", "30", "10"]) == 1
    assert "edge-cleanup: nothing was removed: the list of versions does not list" in capsys.readouterr().err


def test_the_workflow_removes_only_with_the_repositorys_variable_on() -> None:
    """The switch: without it the job that may write packages does not run, and the other can only read them."""
    listing_job, removing_job = WORKFLOW.read_text().split("\n  list:\n")[1].split("\n  remove:\n")
    assert "if: ${{ vars.EDGE_CLEANUP_DELETES != 'true' }}" in listing_job
    assert "packages: read" in listing_job
    assert "edge_cleanup.py list " in listing_job
    assert "write" not in listing_job
    assert "if: ${{ vars.EDGE_CLEANUP_DELETES == 'true' }}" in removing_job
    assert "edge_cleanup.py remove " in removing_job
