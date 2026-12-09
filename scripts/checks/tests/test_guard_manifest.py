"""The guards' manifest: a guard file changed, added or removed without the owner's record fails the stage `guards`."""

from __future__ import annotations

import json
from pathlib import Path

import guard_manifest as manifest
import pytest
from config_guard import Approvals

QUALITY_SHA = "f2ca1bb6c7e907d06dafe4687e579fce76b37e4e93b7605022da52e6ccc26fd2"  # sha256 of "test\n"


def repo(tmp_path: Path, guards: dict[str, str] | None) -> tuple[Path, list[Path]]:
    root = tmp_path / "repo"
    (root / ".claude").mkdir(parents=True)
    (root / "scripts").mkdir()
    (root / "scripts/quality.sh").write_text("test\n", encoding="utf-8")
    (root / "README.md").write_text("readme\n", encoding="utf-8")
    document = {"note": "x", "approved": [], **({"guards": guards} if guards is not None else {})}
    (root / ".claude/approved-weakenings.json").write_text(json.dumps(document), encoding="utf-8")
    return root, [root / "scripts/quality.sh", root / "README.md", root / "gone.txt"]


def test_the_guards_as_recorded_pass(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    root, files = repo(tmp_path, {"scripts/quality.sh": QUALITY_SHA})
    assert manifest.check(files, root) == 0
    assert capsys.readouterr().out == "1 guard files, 0 not as the owner recorded\n"


@pytest.mark.parametrize(
    "case",
    [
        ({"scripts/quality.sh": "0" * 64}, "scripts/quality.sh: changed since the owner recorded it"),
        ({}, "scripts/quality.sh: a new guard file the owner has not recorded"),
        (
            {"scripts/quality.sh": QUALITY_SHA, ".githooks/commit-msg": QUALITY_SHA},
            ".githooks/commit-msg: recorded by the owner, now gone",
        ),
        (None, "holds no `guards` record yet"),
    ],
)
def test_a_guard_not_as_recorded_fails(
    tmp_path: Path, capsys: pytest.CaptureFixture[str], case: tuple[dict[str, str] | None, str]
) -> None:
    recorded, named = case
    root, files = repo(tmp_path, recorded)
    assert manifest.check(files, root) == 1
    assert named in capsys.readouterr().err


@pytest.mark.parametrize("case", [(None, "is missing"), ("{ broken", "is malformed")])
def test_no_readable_record_fails(
    tmp_path: Path, capsys: pytest.CaptureFixture[str], case: tuple[str | None, str]
) -> None:
    content, named = case
    root, files = repo(tmp_path, {})
    approvals = root / ".claude/approved-weakenings.json"
    approvals.unlink()
    if content is not None:
        approvals.write_text(content, encoding="utf-8")
    assert manifest.check(files, root) == 1
    assert named in capsys.readouterr().err


def test_recording_needs_a_terminal(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    root, files = repo(tmp_path, {})
    assert manifest.record(files, None, root) == 2
    assert "owner's step" in capsys.readouterr().err
    untouched: Approvals = {"note": "x", "approved": [], "guards": {}}
    assert manifest.approvals(root) == untouched


def test_the_owner_records_after_a_typed_yes(tmp_path: Path) -> None:
    root, files = repo(tmp_path, None)
    assert manifest.record(files, lambda _: "no", root) == 1
    assert manifest.check(files, root) == 1
    assert manifest.record(files, lambda _: "yes\n", root) == 0
    document = manifest.approvals(root)
    assert not isinstance(document, str)
    recorded: Approvals = {"note": manifest.NOTE, "approved": [], "guards": {"scripts/quality.sh": QUALITY_SHA}}
    assert document == recorded
    assert manifest.check(files, root) == 0


def test_a_first_record_writes_the_whole_file(tmp_path: Path) -> None:
    root, files = repo(tmp_path, None)
    (root / ".claude/approved-weakenings.json").unlink()
    assert manifest.record(files, lambda _: "yes", root) == 0
    assert manifest.check(files, root) == 0


def test_the_modes(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(manifest, "repository_files", list)
    monkeypatch.setattr(manifest, "interactive", lambda: False)
    assert manifest.main(["guard_manifest.py", "record"]) == 2
    assert manifest.main(["guard_manifest.py", "other"]) == 2
    assert manifest.main(["guard_manifest.py"]) == 1
