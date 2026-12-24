# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What unfinished work may not carry onto a night branch, each case in a real repository with a bare origin."""

from __future__ import annotations

from pathlib import Path

import night_scan
import pytest
from gitrepo import run_git, write_file
from nights import OUTSIDE, TOKEN, ZERO, branch_of, committed, make_machine, old_history, own_home, released

ADDRESS = "an e-mail address the public main does not hold"
WORD = "a word of the private list"


@pytest.fixture(autouse=True)
def _home(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    own_home(tmp_path, monkeypatch)


@pytest.fixture(name="root")
def main_copy(tmp_path: Path) -> Path:
    return make_machine(tmp_path)[0]


def private_list(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, text: str) -> None:
    """A private word list outside the repository, named by VIKHA_PRIVATE_WORDS."""
    monkeypatch.setenv("VIKHA_PRIVATE_WORDS", str(write_file(tmp_path, "words.txt", text)))


@pytest.mark.parametrize(
    "case",
    [
        ("refs/heads/night/2026-12-24/main-copy", True),
        ("refs/heads/night/2026-12-24/stash-1a2b3c4", True),
        ("refs/heads/main", False),
        ("refs/heads/night/main", False),
        ("refs/heads/night/2026-12-24/", False),
        ("refs/heads/night/2026-12-24/a/b", False),
        ("refs/heads/night/2026-12-24/A", False),
        ("refs/heads/night/2026-12-24/a\n", False),
        ("refs/tags/night/2026-12-24/a", False),
        ("xrefs/heads/night/2026-12-24/a", False),
    ],
)
def test_only_a_dated_and_named_branch_under_night_is_a_night_branch(case: tuple[str, bool]) -> None:
    ref, is_night = case
    assert (night_scan.NIGHT.fullmatch(ref) is not None) is is_night


def test_work_built_on_what_github_holds_and_carrying_nothing_private_may_go(root: Path) -> None:
    run_git(root, "checkout", "-q", "-b", "wip")
    sha = committed(root, {"notes.txt": "a plan for dana@acme.example\n"}, "wip\n\nBy noreply@anthropic.com")
    assert night_scan.unfit(root, sha, ZERO) == []
    assert night_scan.unfit(root, sha, "") == []


@pytest.mark.parametrize(
    "case",
    [
        ({"notes.txt": f"one {TOKEN} two {TOKEN}\n"}, "wip", "notes.txt: GitHub token (2x)"),
        ({"notes.txt": "x\n"}, f"wip {TOKEN}", "message: GitHub token (1x)"),
        ({"with space.txt": f"{TOKEN}\n"}, "wip", "with space.txt: GitHub token (1x)"),
        ({"notes.txt": f"++ b/{TOKEN}\n"}, "wip", "notes.txt: GitHub token (1x)"),
        ({"notes.txt": f"a\r{TOKEN}"}, "wip", "notes.txt: GitHub token (1x)"),
        ({"apps/.env": ""}, "wip", "apps/.env: a secret file (1x)"),
        ({".secrets/key": "x\n"}, "wip", ".secrets/key: a secret file (1x)"),
        ({"notes.txt": f"ask {OUTSIDE}, or {OUTSIDE.upper()}\n"}, "wip", f"notes.txt: {ADDRESS} (2x)"),
        ({"notes.txt": "x\n"}, f"for {OUTSIDE}", f"message: {ADDRESS} (1x)"),
        ({".gitattributes": "*.txt -diff\n", "notes.txt": TOKEN}, "wip", "notes.txt: GitHub token (1x)"),
    ],
)
def test_ac4_a_secret_a_secret_file_and_an_outside_address_are_named_by_commit_and_place_and_never_shown(
    root: Path, case: tuple[dict[str, str], str, str]
) -> None:
    files, message, finding = case
    run_git(root, "checkout", "-q", "-b", "wip")
    sha = committed(root, files, message)
    assert night_scan.unfit(root, sha, ZERO) == [f"{sha[:9]} {finding}"]


def test_a_secret_a_later_commit_took_out_again_is_still_found_in_the_commit_that_holds_it(root: Path) -> None:
    first = branch_of(root, "wip", {"notes.txt": f"{TOKEN}\n"})
    run_git(root, "checkout", "-q", "wip")
    last = committed(root, {"notes.txt": "gone\n"})
    assert night_scan.unfit(root, last, ZERO) == [f"{first[:9]} notes.txt: GitHub token (1x)"]


def test_a_file_renamed_to_a_secret_one_is_found_and_a_secret_file_taken_out_is_no_reason(root: Path) -> None:
    released(root, {"plain.txt": "one\ntwo\nthree\n", ".env": "x\n"})
    run_git(root, "checkout", "-q", "-b", "wip")
    run_git(root, "rm", "-q", ".env")
    assert night_scan.unfit(root, committed(root, {}), ZERO) == []
    (root / "apps").mkdir()
    run_git(root, "mv", "plain.txt", "apps/.env")
    sha = committed(root, {})
    assert night_scan.unfit(root, sha, ZERO) == [f"{sha[:9]} apps/.env: a secret file (1x)"]


def test_a_file_that_is_no_utf_8_is_read_too(root: Path) -> None:
    run_git(root, "checkout", "-q", "-b", "wip")
    (root / "latin.txt").write_bytes(b"caf\xe9 " + TOKEN.encode() + b"\n")
    sha = committed(root, {})
    assert night_scan.unfit(root, sha, ZERO) == [f"{sha[:9]} latin.txt: GitHub token (1x)"]


@pytest.mark.parametrize(
    "address",
    [
        "dana@acme.example",
        "a@b.test",
        "a@b.invalid",
        "a@b.localhost",
        "a@Example.com",
        "a@example.org",
        "a@example.net",
        "noreply@lumen-works.io",
        "12+dana@users.noreply.github.com",
    ],
)
def test_ac4_an_address_nobody_reads_mail_at_is_fine(root: Path, address: str) -> None:
    assert night_scan.unfit(root, branch_of(root, "wip", {"notes.txt": f"{address}\n"}), ZERO) == []


def test_ac4_an_address_main_holds_is_fine_and_one_that_only_ends_like_it_is_not(root: Path) -> None:
    released(root, {"team.txt": f"{OUTSIDE}\n"})
    same = branch_of(root, "same", {"notes.txt": f"<{OUTSIDE.capitalize()}> or ...{OUTSIDE}\n"})
    assert night_scan.unfit(root, same, ZERO) == []
    tail = branch_of(root, "tail", {"notes.txt": OUTSIDE.removeprefix("da")})
    assert night_scan.unfit(root, tail, ZERO) == [f"{tail[:9]} notes.txt: {ADDRESS} (1x)"]


def test_an_address_in_the_designer_s_drop_is_fine_and_a_secret_there_is_still_found(root: Path) -> None:
    drop = {
        "apps/gantt/design-system/.env": f"{OUTSIDE}\n",
        "apps/gantt/design-system/bundle.js": f"invite {OUTSIDE}\n",
        "apps/gantt/design-system/ui/kit.js": f"{OUTSIDE} {TOKEN}\n",
    }
    sha = branch_of(root, "wip", drop)
    assert night_scan.unfit(root, sha, ZERO) == [
        f"{sha[:9]} apps/gantt/design-system/.env: a secret file (1x)",
        f"{sha[:9]} apps/gantt/design-system/ui/kit.js: GitHub token (1x)",
    ]


def test_an_address_beside_the_designer_s_drop_or_in_a_folder_named_like_it_is_still_found(root: Path) -> None:
    names = ["apps/gantt/design-system-old/a.js", "apps/gantt/design-system/a.js", "notes.txt"]
    names += ["x/apps/gantt/design-system/a.js"]
    sha = branch_of(root, "wip", dict.fromkeys(names, f"{OUTSIDE}\n"))
    assert night_scan.unfit(root, sha, ZERO) == [
        f"{sha[:9]} apps/gantt/design-system-old/a.js: {ADDRESS} (1x)",
        f"{sha[:9]} notes.txt: {ADDRESS} (1x)",
        f"{sha[:9]} x/apps/gantt/design-system/a.js: {ADDRESS} (1x)",
    ]


def test_ac4_a_word_of_the_private_list_is_counted_and_never_shown_even_when_a_file_is_named_by_it(
    root: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    private_list(tmp_path, monkeypatch, "# clients\nZephyrcorp\n\nOmar B\n")
    text = "zephyrcorp and Omar B, not Zephyrcorporation\n"
    sha = branch_of(root, "wip", {"notes.txt": text, "Zephyrcorp.md": "x\n"})
    assert night_scan.unfit(root, sha, ZERO) == [
        f"{sha[:9]} a file whose name holds it: {WORD} (1x)",
        f"{sha[:9]} notes.txt: {WORD} (2x)",
    ]


def test_without_a_readable_private_list_words_are_not_checked_and_it_says_so(
    root: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sha = branch_of(root, "wip", {"notes.txt": "Zephyrcorp\n"})
    assert (night_scan.unfit(root, sha, ZERO), night_scan.is_private_list_in_use()) == ([], False)
    monkeypatch.setenv("VIKHA_PRIVATE_WORDS", str(tmp_path / "gone.txt"))
    assert (night_scan.unfit(root, sha, ZERO), night_scan.is_private_list_in_use()) == ([], False)
    private_list(tmp_path, monkeypatch, "Zephyrcorp\n")
    assert night_scan.is_private_list_in_use() is True


def test_ac4_history_not_built_on_what_github_holds_is_refused_with_its_count_and_not_read(root: Path) -> None:
    tree = run_git(root, "rev-parse", f"{branch_of(root, 'wip', {'notes.txt': TOKEN})}^{{tree}}")
    tip = run_git(root, "commit-tree", tree, "-p", old_history(root, 3), "-m", "old 4")
    refused = ["commits not built on what GitHub holds: 3 (history from before the repository went public)"]
    assert night_scan.unfit(root, tip, ZERO) == refused
    joined = run_git(root, "commit-tree", tree, "-p", "origin/main", "-p", tip, "-m", "both")
    assert night_scan.unfit(root, joined, ZERO) == refused


def test_ac4_a_stash_with_untracked_files_may_go_and_its_untracked_files_are_read(root: Path) -> None:
    write_file(root, "a.txt", "two\n")
    write_file(root, "fresh.txt", "x\n")
    run_git(root, "stash", "push", "-q", "-u")
    assert night_scan.unfit(root, run_git(root, "rev-parse", "stash@{0}"), ZERO) == []
    write_file(root, "fresh.txt", f"{TOKEN}\n")
    run_git(root, "stash", "push", "-q", "-u")
    untracked = run_git(root, "rev-parse", "stash@{0}^3")
    found = night_scan.unfit(root, run_git(root, "rev-parse", "stash@{0}"), ZERO)
    assert found == [f"{untracked[:9]} fresh.txt: GitHub token (1x)"]


def test_ac2_a_night_branch_is_only_added_to_never_rewritten(root: Path) -> None:
    first = branch_of(root, "first", {"notes.txt": "one\n"})
    other = branch_of(root, "other", {"notes.txt": f"{TOKEN}\n"})
    run_git(root, "checkout", "-q", "first")
    after = committed(root, {"notes.txt": "two\n"})
    rewritten = ["a night branch is only added to, never rewritten"]
    assert night_scan.unfit(root, after, first) == []
    assert night_scan.unfit(root, other, first) == rewritten
    assert night_scan.unfit(root, after, "1" * 40) == rewritten
