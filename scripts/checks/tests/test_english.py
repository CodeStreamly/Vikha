# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""English only: Cyrillic found in the repository's files, the design system's drop left out."""

from __future__ import annotations

from pathlib import Path

import english
import pytest
import repo
from repo import ROOT

# Built from code points, so this test file holds no Cyrillic itself.
WORD = "".join(chr(c) for c in (0x0437, 0x0430, 0x0434, 0x0430, 0x0447, 0x0430))  # "task", Russian
UKRAINIAN_YI = chr(0x0457)
EXTENDED = chr(0x1C80)


@pytest.mark.parametrize(("ch", "expected"), [(WORD[0], True), (UKRAINIAN_YI, True), (EXTENDED, True), ("a", False)])
def test_cyrillic_letters_by_block(ch: str, expected: bool) -> None:
    assert english.is_cyrillic(ch) is expected


def test_a_file_with_cyrillic_is_reported_by_line(tmp_path: Path) -> None:
    (tmp_path / "a.py").write_text(f"x = 1\n# {WORD}\n", encoding="utf-8")
    assert english.findings(tmp_path / "a.py", tmp_path) == [f"a.py:2: # {WORD}"]


def test_the_design_system_binary_and_missing_files_are_skipped(tmp_path: Path) -> None:
    drop = tmp_path / "apps/gantt/design-system"
    drop.mkdir(parents=True)
    (drop / "i18n.js").write_text(WORD, encoding="utf-8")
    (tmp_path / "b.bin").write_bytes(b"\xff\xfe\x00")
    assert english.findings(drop / "i18n.js", tmp_path) == []
    assert english.findings(tmp_path / "b.bin", tmp_path) == []
    assert english.findings(tmp_path / "gone.py", tmp_path) == []


def test_the_check_scans_the_whole_tree(capsys: pytest.CaptureFixture[str]) -> None:
    assert english.check() == 0
    assert "lines with Cyrillic" in capsys.readouterr().out


def test_a_tree_too_small_fails(monkeypatch: pytest.MonkeyPatch) -> None:
    def one_file() -> list[Path]:
        return [ROOT / "README.md"]

    monkeypatch.setattr(repo, "repository_files", one_file)
    assert english.check() == 1


def test_a_finding_fails_the_scan(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    def bad(path: Path) -> list[str]:
        return [f"{path.name}:1: bad"]

    assert repo.scan(bad, "found") == 1
    assert ":1: bad" in capsys.readouterr().err
