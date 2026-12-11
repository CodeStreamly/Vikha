"""The item in progress is fresh, and an ask of several parts has as many items."""

from __future__ import annotations

import json
import os
from pathlib import Path

import ask_parts as parts
import pytest
from parsing import Json


@pytest.fixture(autouse=True)
def noted_here(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    def here(session: str) -> Path:
        return tmp_path / f"asked.{session}"

    monkeypatch.setattr(parts, "asked_file", here)


def item(folder: Path, number: int, at: float, **metadata: str) -> None:
    folder.mkdir(exist_ok=True)
    path = folder / f"{number}.json"
    saved: Json = {"id": str(number), "status": "in_progress", "metadata": dict(metadata)}
    path.write_text(json.dumps(saved))
    os.utime(path, (at, at))


def asked(text: str, at: float) -> None:
    parts.note("s", text)
    os.utime(parts.asked_file("s"), (at, at))


NOW = 1_800_000_000.0


def test_an_item_older_than_the_owners_message_or_15_minutes_is_refused(tmp_path: Path) -> None:
    folder = tmp_path / "list"
    item(folder, 1, NOW - 120)
    asked("fix the hook", NOW - 60)
    assert "what you do now" in str(parts.refusal("s", folder, NOW))
    item(folder, 1, NOW - 30)
    assert parts.refusal("s", folder, NOW) is None
    assert "15 minutes" in str(parts.refusal("s", folder, NOW + 16 * 60))
    assert parts.refusal("other", folder, NOW) is None  # no message noted: nothing to judge by


def test_a_numbered_ask_needs_as_many_items() -> None:
    assert parts.parts_of("1) docs\n2) tasks\n3) hook") == 3
    assert parts.parts_of("- one\n- two\nand some text") == 2
    assert parts.parts_of("<pasted_content id=1>\n1) a\n2) b\n</pasted_content id=1>\nlook") == 0
    assert parts.parts_of("just one thing") == 0


def test_an_ask_of_several_parts_with_one_item_is_refused(tmp_path: Path) -> None:
    folder = tmp_path / "list"
    asked("1) docs\n2) tasks\n3) hook", NOW - 60)
    item(folder, 1, NOW - 30)
    assert "split it into numbered items" in str(parts.refusal("s", folder, NOW))
    item(folder, 2, NOW - 20)
    item(folder, 3, NOW - 10)
    assert parts.refusal("s", folder, NOW) is None


def test_a_long_ask_needs_two_items_unless_one_says_single_step(tmp_path: Path) -> None:
    folder = tmp_path / "list"
    asked("x" * 600, NOW - 60)
    item(folder, 1, NOW - 30)
    assert "split it" in str(parts.refusal("s", folder, NOW))
    item(folder, 1, NOW - 30, single_step="one rename across the files")
    assert parts.refusal("s", folder, NOW) is None
    asked("<pasted_content id=2>" + "y" * 900 + "</pasted_content id=2> see", NOW - 20)
    item(folder, 1, NOW - 10)
    assert parts.refusal("s", folder, NOW) is None  # a long paste is not a long ask
