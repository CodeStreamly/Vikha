# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A design version is taken from its release only when every file is the one its SHA256SUMS names (#335)."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field
from pathlib import Path

import design_pull
import design_release
import pytest
import test_design_pull
from gitrepo import run_git
from test_design_pull import origin_and_clone

TAG = "v2026.12.19.2"
FILES = {"bundle.js": "project/components/bundle.js", "fonts/plex.woff2": "project/components/fonts/plex.woff2"}
ASSETS = {"bundle.js": b"export const GanttApp = 1;\n", "plex.woff2": b"\x00font"}
own_home = test_design_pull.own_home


class FakeRelease:
    """GitHub's CLI as `release download` needs it: each call kept, the release's assets written into `--dir`."""

    def __init__(self) -> None:
        self.assets: dict[str, bytes] = dict(ASSETS)
        self.sums = "".join(f"{hashlib.sha256(ASSETS[Path(p).name]).hexdigest()}  {p}\n" for p in FILES.values())
        self.answer = (True, "")
        self.calls: list[tuple[str, ...]] = []

    def __call__(self, *args: str) -> tuple[bool, str]:
        self.calls.append(args)
        folder = Path(args[args.index("--dir") + 1])
        for name, content in self.assets.items():
            (folder / name).write_bytes(content)
        (folder / "SHA256SUMS").write_text(self.sums)
        return self.answer


@dataclass
class Release:
    """The stand-in design repository's clone, the design system's folder here, the tag's commit and the fake CLI."""

    clone: Path
    target: Path
    tagged: str
    gh: FakeRelease = field(default_factory=FakeRelease)


@pytest.fixture(name="release")
def design_release_of_a_tag(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Release:
    """A clone whose origin holds the tag, a `VERSION.json` taking FILES, and the fake put in place of the CLI."""
    origin, clone = origin_and_clone(tmp_path)
    run_git(origin, "tag", "-a", TAG, "-m", "Design version", "HEAD")
    target = tmp_path / "design-system"
    target.mkdir()
    content: dict[str, object] = {"what": "the design system", "files": FILES}
    (target / "VERSION.json").write_text(json.dumps(content))
    made = Release(clone, target, run_git(origin, "rev-parse", "HEAD"))
    monkeypatch.setattr(design_release, "gh", made.gh)
    return made


def taken(release: Release, capsys: pytest.CaptureFixture[str]) -> tuple[int, str]:
    """The exit code of taking TAG, and what it wrote."""
    code = design_release.take(TAG, release.clone, release.target)
    out = capsys.readouterr()
    return code, out.err or out.out


def version_of(release: Release) -> object:
    """What `VERSION.json` in the design system's folder holds now."""
    loaded: object = json.loads((release.target / "VERSION.json").read_text())
    return loaded


def test_ac1_every_file_is_copied_unchanged_from_the_release(
    release: Release, capsys: pytest.CaptureFixture[str]
) -> None:
    code, text = taken(release, capsys)
    copies = ((release.target / "bundle.js").read_bytes(), (release.target / "fonts/plex.woff2").read_bytes())
    assert (code, copies) == (0, (ASSETS["bundle.js"], ASSETS["plex.woff2"]))
    assert text == f"design {TAG} is taken: 2 files, commit {release.tagged}.\n"
    assert release.gh.calls[0][:3] == ("release", "download", TAG)


def test_ac3_the_tag_its_commit_and_each_sha256_are_written_into_version_json(
    release: Release, capsys: pytest.CaptureFixture[str]
) -> None:
    taken(release, capsys)
    assert version_of(release) == {
        "what": "the design system",
        "files": FILES,
        "source": f"https://github.com/CodeStreamly/Vikha-design at tag {TAG} (commit {release.tagged}), "
        "its release checked against SHA256SUMS",
        "commit": release.tagged,
        "version": TAG,
        "sha256": {
            "bundle.js": "de6b3d8490da15574bc39ca6cd135b4341a34bf5fe93be89ea7997bf55b466a5",
            "fonts/plex.woff2": "df877ac4ec846f31d905de06a2795944f3235a1d04246e1a0bca64bba1143c7e",
        },
    }


@pytest.mark.parametrize(
    "case",
    [
        (
            {"bundle.js": b"tampered", "plex.woff2": ASSETS["plex.woff2"]},
            "project/components/bundle.js in the release is not the file SHA256SUMS names",
        ),
        ({"bundle.js": ASSETS["bundle.js"]}, "the release has no project/components/fonts/plex.woff2"),
    ],
)
def test_ac2_a_file_missing_or_of_another_sha256_copies_nothing_and_is_named(
    release: Release, capsys: pytest.CaptureFixture[str], case: tuple[dict[str, bytes], str]
) -> None:
    release.gh.assets, why = case
    code, text = taken(release, capsys)
    assert (code, text, sorted(p.name for p in release.target.iterdir())) == (
        1,
        f"design release: {why}: nothing is copied\n",
        ["VERSION.json"],
    )


def test_ac2_a_file_sha256sums_does_not_list_copies_nothing(
    release: Release, capsys: pytest.CaptureFixture[str]
) -> None:
    release.gh.sums = release.gh.sums.splitlines(keepends=True)[0]
    code, text = taken(release, capsys)
    why = "the release has no project/components/fonts/plex.woff2: nothing is copied"
    assert (code, text) == (1, f"design release: {why}\n")
    assert version_of(release) == {"what": "the design system", "files": FILES}


@pytest.mark.parametrize("tag", ["2026.12.19", "v2026.12.19-rc", "v26.12.19", "v2026.12.19.2 --clobber", ""])
def test_ac4_a_tag_not_written_as_a_version_is_refused_before_any_download(
    release: Release, capsys: pytest.CaptureFixture[str], tag: str
) -> None:
    code = design_release.main([tag])
    assert (code, release.gh.calls) == (2, [])
    assert "usage: design_release.py <tag>" in capsys.readouterr().err


def test_ac5_a_release_file_version_json_does_not_take_is_named_and_the_rest_copied(
    release: Release, capsys: pytest.CaptureFixture[str]
) -> None:
    release.gh.assets["extra.svg"] = b"<svg/>"
    code, text = taken(release, capsys)
    assert (code, (release.target / "extra.svg").exists()) == (0, False)
    assert text == (
        f"design {TAG} is taken: 2 files, commit {release.tagged}; "
        "the release also holds extra.svg, which VERSION.json does not take.\n"
    )


@pytest.mark.parametrize(
    "case",
    [
        ({"../../.githooks/pre-commit": "project/x.js"}, "VERSION.json names ../../.githooks/pre-commit, which"),
        ({"/etc/x": "project/x.js"}, "VERSION.json names /etc/x, which"),
        ({"bundle.js": 7}, "VERSION.json names bundle.js, which"),
        ({}, "VERSION.json names no files to take"),
    ],
)
def test_a_version_json_naming_a_file_outside_the_folder_is_refused_before_any_download(
    release: Release, capsys: pytest.CaptureFixture[str], case: tuple[object, str]
) -> None:
    files, why = case
    content: dict[str, object] = {"files": files}
    (release.target / "VERSION.json").write_text(json.dumps(content))
    code, text = taken(release, capsys)
    assert release.gh.calls == []
    assert (code, text.startswith(f"design release: {why}")) == (1, True)


def test_a_release_that_is_not_downloaded_is_said_and_nothing_copied(
    release: Release, capsys: pytest.CaptureFixture[str]
) -> None:
    release.gh.answer = (False, "release not found")
    code, text = taken(release, capsys)
    assert (code, text) == (1, f"design release: the release of {TAG} was not downloaded: release not found\n")
    assert sorted(p.name for p in release.target.iterdir()) == ["VERSION.json"]


def test_a_tag_the_design_repository_lacks_is_refused(release: Release, capsys: pytest.CaptureFixture[str]) -> None:
    code = design_release.take("v2026.12.20", release.clone, release.target)
    assert (code, "git fetch of the tag v2026.12.20 failed" in capsys.readouterr().err) == (1, True)


def test_a_folder_that_is_not_the_design_clone_is_refused_before_any_download(
    release: Release, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    code = design_release.take(TAG, tmp_path / "nowhere", release.target)
    assert (code, release.gh.calls) == (1, [])
    assert capsys.readouterr().err == f"design release: no clone of the design repository at {tmp_path / 'nowhere'}\n"


@pytest.mark.parametrize("linked", ["fonts", "bundle.js"])
def test_a_symbolic_link_in_the_folder_is_never_followed_outside_it(
    release: Release, capsys: pytest.CaptureFixture[str], linked: str
) -> None:
    outside = release.target.parent / "outside"
    outside.mkdir()
    (outside / "bundle.js").write_text("kept")
    (release.target / linked).symlink_to(outside if linked == "fonts" else outside / "bundle.js")
    code, text = taken(release, capsys)
    assert (code, text.startswith("design release: a file of the folder is a symbolic link")) == (1, True)
    assert (sorted(p.name for p in outside.iterdir()), (outside / "bundle.js").read_text()) == (["bundle.js"], "kept")


def test_a_version_json_that_is_a_symbolic_link_is_neither_read_nor_written(
    release: Release, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    elsewhere = tmp_path / "elsewhere.json"
    kept = (release.target / "VERSION.json").read_text()
    elsewhere.write_text(kept)
    (release.target / "VERSION.json").unlink()
    (release.target / "VERSION.json").symlink_to(elsewhere)
    code, text = taken(release, capsys)
    assert (code, release.gh.calls) == (1, [])
    assert text.startswith("design release: VERSION.json is not a plain file of the folder")
    assert elsewhere.read_text() == kept


def test_a_folder_reached_through_a_symbolic_link_is_refused_before_any_download(
    release: Release, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    (tmp_path / "through").symlink_to(release.target)
    code = design_release.take(TAG, release.clone, tmp_path / "through")
    assert (code, release.gh.calls) == (1, [])
    assert capsys.readouterr().err == f"design release: {tmp_path / 'through'} is reached through a symbolic link\n"


def test_every_file_the_repository_s_version_json_names_is_one_the_folder_takes() -> None:
    read = design_release.read_version(design_release.FOLDER)
    assert (isinstance(read, tuple), len(read[1]) if isinstance(read, tuple) else read) == (True, 26)


def test_main_takes_the_tag_into_the_design_system_folder_of_the_clone_the_rules_name(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    asked: list[tuple[str, Path, Path]] = []

    def take(tag: str, clone: Path, target: Path) -> int:
        asked.append((tag, clone, target))
        return 0

    monkeypatch.setattr(design_release, "take", take)
    assert design_release.main([TAG]) == 0
    assert asked == [(TAG, design_pull.clone_path(), design_release.FOLDER)]
