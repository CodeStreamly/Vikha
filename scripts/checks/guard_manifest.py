"""The guards as the owner last saw them: a sha256 of each guard file, kept in his approvals file, checked every run.

The guard files are `guarded.GUARDS` among the files git tracks or would track: the hooks' settings, the checks in
`scripts/checks/`, the stage runner, git's hooks and the lint configs. Their hashes live under `guards` in
`.claude/approved-weakenings.json`, the file only the owner writes (agents are denied it by the permissions in
`.claude/settings.json` and by every hook). So a guard changed without the owner fails the stage `guards`, whatever
route the change took. The owner reads the change, then records it.

    uv run python scripts/checks/guard_manifest.py           the stage `guards`: every guard file as recorded
    uv run python scripts/checks/guard_manifest.py record    the owner, in his own terminal: record the hashes

`record` needs a terminal and a typed `yes` after the list of what changed; the shell guard refuses it to an agent.
"""

from __future__ import annotations

import hashlib
import json
import sys
from collections.abc import Callable
from pathlib import Path

from config_guard import APPROVED, Approvals
from guarded import APPROVALS, GUARDS, matches
from parsing import interactive
from pydantic import ValidationError
from repo import ROOT, report, repository_files

NOTE = (
    "Weakenings of a quality gate the owner allowed, one entry each: the file, the change exactly as "
    "scripts/checks/config_guard.py names it, the reason and the date; and under `guards` the sha256 of each guard "
    "file as the owner last read it (scripts/checks/guard_manifest.py). Only the owner edits this file, by hand; "
    "the hooks refuse an agent's write to it."
)


def guard_files(files: list[Path], root: Path) -> list[str]:
    """The guard files among `files`, relative to the repository, in order."""
    found = (path.relative_to(root).as_posix() for path in files if path.is_file())
    return sorted(name for name in found if "node_modules" not in name.split("/") and matches(name, GUARDS))


def hashes(names: list[str], root: Path) -> dict[str, str]:
    """The sha256 of each file, by its relative path."""
    return {name: hashlib.sha256((root / name).read_bytes()).hexdigest() for name in names}


def approvals(root: Path) -> Approvals | str:
    """The owner's file, or why it cannot be read."""
    path = root / APPROVALS
    if not path.is_file():
        return f"{APPROVALS} is missing"
    try:
        return APPROVED.validate_json(path.read_bytes())
    except ValidationError as error:
        return f"{APPROVALS} is malformed: {error.error_count()} errors"


def differences(recorded: dict[str, str], actual: dict[str, str]) -> list[str]:
    """Each guard file that changed, came or went since the owner recorded the hashes."""
    changed = [
        f"{name}: changed since the owner recorded it"
        for name in actual
        if recorded.get(name, actual[name]) != actual[name]
    ]
    came = [f"{name}: a new guard file the owner has not recorded" for name in actual if name not in recorded]
    went = [f"{name}: recorded by the owner, now gone" for name in recorded if name not in actual]
    return changed + came + went


def check(files: list[Path], root: Path = ROOT) -> int:
    """The stage: fail on any guard file that differs from the owner's record, or on no record at all."""
    document = approvals(root)
    actual = hashes(guard_files(files, root), root)
    if isinstance(document, str) or "guards" not in document:
        why = document if isinstance(document, str) else f"{APPROVALS} holds no `guards` record yet"
        return report([f"{why}: the owner runs `uv run python scripts/checks/guard_manifest.py record`"], "no record")
    found = differences(document["guards"], actual)
    hint = [" the owner reads these changes, then runs `uv run python scripts/checks/guard_manifest.py record`"]
    return report(found + hint if found else [], f"{len(actual)} guard files, {len(found)} not as the owner recorded")


def record(files: list[Path], answer: Callable[[str], str] | None, root: Path = ROOT) -> int:
    """The owner's step: show what changed, and on a typed `yes` write the hashes (no terminal, no `answer`)."""
    if answer is None:
        print("record is the owner's step, typed in his own terminal", file=sys.stderr)
        return 2
    document = approvals(root)
    base: Approvals = {"note": NOTE, "approved": []} if isinstance(document, str) else document
    actual = hashes(guard_files(files, root), root)
    for line in differences(base.get("guards", {}), actual) or ["nothing changed"]:
        print(line)
    if answer("Record these hashes as the guards you have read? Type yes: ").strip() != "yes":
        print("Nothing recorded.")
        return 1
    updated = {**base, "note": NOTE, "guards": actual}
    (root / APPROVALS).write_text(json.dumps(updated, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Recorded {len(actual)} guard files in {APPROVALS}.")
    return 0


def main(argv: list[str]) -> int:
    """No argument: the stage; `record`: the owner's step; anything else prints the usage."""
    if argv[1:] == []:
        return check(repository_files())
    if argv[1:] == ["record"]:
        return record(repository_files(), input if interactive() else None)
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
