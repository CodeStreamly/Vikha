"""The design guard: the designer's drop is never patched; only a whole new version, as VERSION.json names it, comes in."""

from __future__ import annotations

import hashlib
import io
import json
from pathlib import Path

import design_guard as guard
import pytest
from hookcalls import call, edit, reason_of, write
from parsing import Json

DROP = "apps/gantt/design-system"
PUBLISHED = "export const GanttApp = 1;\n"
NEXT = "export const GanttApp = 2;\n"


def manifest(version: str, bundle: str) -> str:
    hashes: Json = {"bundle.js": hashlib.sha256(bundle.encode()).hexdigest()}
    document: Json = {"version": version, "sha256": hashes}
    return json.dumps(document)


def make_root(tmp_path: Path) -> Path:
    drop = tmp_path / DROP
    drop.mkdir(parents=True)
    (drop / "bundle.js").write_text(PUBLISHED)
    (drop / "VERSION.json").write_text(manifest("1-a", PUBLISHED))
    return tmp_path


@pytest.mark.parametrize(
    "event",
    [
        edit(f"{DROP}/bundle.js", "1;", "3;"),
        call("MultiEdit", file_path=f"{DROP}/tokens.css", edits=[{"old_string": "a", "new_string": "b"}]),
        call("NotebookEdit", notebook_path=f"{DROP}/notes.ipynb", new_source="x"),
        write(f"{DROP}/bundle.js", "export const GanttApp = 'patched';\n"),
        write(f"{DROP}/extra.css", ".mine { color: red; }\n"),
        write("apps/gantt/Design-System/bundle.js", "patched"),
    ],
)
def test_a_patch_of_the_drop_is_refused(tmp_path: Path, event: dict[str, Json]) -> None:
    reason = guard.decide(event, make_root(tmp_path))
    assert reason is not None
    assert "never patch it (.claude/rules/design.md)" in reason


def test_version_json_changes_only_with_a_new_version(tmp_path: Path) -> None:
    root = make_root(tmp_path)
    same = guard.decide(write(f"{DROP}/VERSION.json", manifest("1-a", NEXT)), root)
    assert same is not None
    assert "changes only to declare a new `version`" in same
    notebook = guard.decide(call("NotebookEdit", notebook_path=f"{DROP}/VERSION.json", new_source="x"), root)
    assert notebook is not None
    assert "never patch it" in notebook


def test_a_file_of_the_same_version_already_in_the_drop_may_be_added_to_version_json(tmp_path: Path) -> None:
    root = make_root(tmp_path)
    hashes: dict[str, Json] = {
        "bundle.js": hashlib.sha256(PUBLISHED.encode()).hexdigest(),
        "fonts/plex.woff2": hashlib.sha256(b"font").hexdigest(),
    }
    kept: Json = {"version": "1-a", "sha256": hashes}
    absent = guard.decide(write(f"{DROP}/VERSION.json", json.dumps(kept)), root)
    assert absent is not None
    (tmp_path / DROP / "fonts").mkdir()
    (tmp_path / DROP / "fonts" / "plex.woff2").write_bytes(b"other")
    assert guard.decide(write(f"{DROP}/VERSION.json", json.dumps(kept)), root) is not None
    (tmp_path / DROP / "fonts" / "plex.woff2").write_bytes(b"font")
    assert guard.decide(write(f"{DROP}/VERSION.json", json.dumps(kept)), root) is None
    hashes["../outside"] = hashlib.sha256(b"font").hexdigest()
    assert guard.decide(write(f"{DROP}/VERSION.json", json.dumps(kept)), root) is not None
    del hashes["../outside"]
    no_hashes: Json = {"version": "1-a", "sha256": "x"}
    shapeless = guard.decide(write(f"{DROP}/VERSION.json", json.dumps(no_hashes)), root)
    assert shapeless is not None
    hashes["bundle.js"] = hashlib.sha256(NEXT.encode()).hexdigest()
    swapped = guard.decide(write(f"{DROP}/VERSION.json", json.dumps(kept)), root)
    assert swapped is not None
    assert "changes only to declare a new `version`" in swapped


def test_taking_a_new_version_whole_passes(tmp_path: Path) -> None:
    root = make_root(tmp_path)
    assert guard.decide(write(f"{DROP}/VERSION.json", manifest("2-b", NEXT)), root) is None
    assert guard.decide(edit(f"{DROP}/VERSION.json", '"1-a"', '"2-b"'), root) is None
    (root / DROP / "VERSION.json").write_text(manifest("2-b", NEXT))
    assert guard.decide(write(f"{DROP}/bundle.js", NEXT), root) is None


def test_calls_outside_the_drop_pass(tmp_path: Path) -> None:
    root = make_root(tmp_path)
    outside: list[dict[str, Json]] = [
        write("apps/gantt/web/src/main.ts", "export {};\n"),
        write("/elsewhere/apps/gantt/design-system/bundle.js", "x"),
        call("Bash", command="cp a apps/gantt/design-system/bundle.js"),
        {"tool_name": "Write", "tool_input": "not a dict"},
    ]
    assert [guard.decide(event, root) for event in outside] == [None] * len(outside)


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ('{"sha256": {"Bundle.JS": "abc", "x": 1}}', {"bundle.js": "abc"}),
        ('{"sha256": "none"}', {}),
        ("[1]", {}),
    ],
)
def test_the_published_hashes_are_read_from_version_json(tmp_path: Path, text: str, expected: dict[str, str]) -> None:
    path = tmp_path / "VERSION.json"
    path.write_text(text)
    assert guard.published(path) == expected
    assert guard.published(tmp_path / "missing.json") == {}


def test_the_hook_denies_with_the_reason(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    event = edit(f"{DROP}/bundle.js", "a", "b")
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(event)))
    assert guard.main(["design_guard.py", "hook"]) == 0
    assert "never patch it" in reason_of(capsys.readouterr().out)
