# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What a mutation run that goes by pieces has found so far, kept in a file between its pieces.

Of each source file it keeps the mutants, what settled each of them, and the test files tried on the rest. A mutant is
settled by the tests that caught it, or by the code alone (it does not compile, or a comment leaves it out). It stays
open while the tests tried so far let it live, do not run it, or meet it only as the file loads (Stryker's `Ignored`,
static): another test may still catch it, so only when every test was tried does its last word count, and that word is
the one Stryker gives with all the tests at once.

Kept only while it is true: a source file, its changed lines or the config changed, and its mutants are made anew; a
test changed or removed, and what it settled is open again. A run of a part of the change leaves what is
kept of the other files as it is. Like Stryker's own incremental run it does not see that a test passes through another
source file that changed.
"""

from __future__ import annotations

from pathlib import Path
from typing import NotRequired, TypedDict

from pydantic import TypeAdapter, ValidationError
from stryker_run import Mutant, Report

LATEST = 50  # pieces an estimate goes by: some runs, so that it follows the tests as they grow
WORDS = ("NoCoverage", "Ignored", "Survived")  # of an open mutant, each one stronger than those before it


class Found(TypedDict):
    """A mutant, and the tests that settled it, each with what it was then; none while it is open."""

    mutant: Mutant
    by: dict[str, str] | None


class Kept(TypedDict):
    """A source file: what it was, its mutants once known, the tests tried on the open ones, and, when no test reads
    the file at all, how many mutants it has."""

    key: str
    found: list[Found] | None
    tried: dict[str, str]
    unrun: NotRequired[int]


type Book = dict[str, Kept]
BOOK: TypeAdapter[Book] = TypeAdapter(dict[str, Kept])


def still_open(kept: Kept) -> list[Found]:
    """The mutants nothing has settled yet."""
    return [one for one in kept["found"] or [] if one["by"] is None]


def still_true(kept: Kept, tests: dict[str, str]) -> Kept:
    """What of it holds with the tests as they are now."""
    found = kept["found"] or []
    lost = [one for one in found if any(tests.get(test) != was for test, was in (one["by"] or {}).items())]
    tried = {test: was for test, was in kept["tried"].items() if tests.get(test) == was}
    # a test that ran it lives no more as it was, so whether it is met only as the file loads is asked from the start
    asked_anew = [
        one for one in still_open(kept) if one["mutant"].get("static") and one["mutant"]["status"] == WORDS[2]
    ]
    if lost or (asked_anew and len(tried) < len(kept["tried"])):
        for one in [*lost, *still_open(kept)]:
            one["mutant"]["status"] = WORDS[0]
            one["by"] = None
        tried = {}
    return {"key": kept["key"], "found": kept["found"], "tried": tried}


def kept_in(path: Path) -> Book:
    """Everything the book on the disk holds; nothing when there is none, or when it is no book of this check."""
    try:
        return BOOK.validate_json(path.read_text(encoding="utf-8")) if path.is_file() else {}
    except ValidationError as error:
        print(f"{path} is not a book of this check and starts anew ({error.error_count()} errors)")
        return {}


def opened(kept: Book, keys: dict[str, str], tests: dict[str, str]) -> Book:
    """The book of these source files, each with what it is now: what is kept of it and still true, else nothing."""
    book: Book = {}
    for file, key in keys.items():
        old = kept.get(file)
        book[file] = still_true(old, tests) if old and old["key"] == key else {"key": key, "found": None, "tried": {}}
    return book


def save(path: Path, book: Book) -> None:
    """Writes the book whole or not at all."""
    path.parent.mkdir(parents=True, exist_ok=True)
    whole = path.with_suffix(".part")
    whole.write_bytes(BOOK.dump_json(book))
    whole.replace(path)


def place(mutant: Mutant) -> tuple[str, str, int, int, int, int]:
    """What makes it that mutant and no other: its change, and from where to where."""
    start, end = mutant["location"]["start"], mutant["location"]["end"]
    spot = (start["line"], start["column"], end["line"], end["column"])
    return (mutant["mutatorName"], mutant.get("replacement", ""), *spot)


def noted(mutant: Mutant, earlier: str = WORDS[0]) -> Mutant:
    """What the book keeps of a mutant; while it is open, the stronger of this word and the earlier one."""
    status = mutant["status"]
    return {
        "status": WORDS[max(WORDS.index(status), WORDS.index(earlier))] if status in WORDS else status,
        "mutatorName": mutant["mutatorName"],
        "replacement": mutant.get("replacement", ""),
        "location": mutant["location"],
        "static": mutant.get("static", False),
    }


def settled_by(mutant: Mutant, report: Report, tried: dict[str, str]) -> dict[str, str] | None:
    """The tests among those tried that settled it, each with what it is now; nothing while it is open."""
    status = mutant["status"]
    if status in WORDS and (status != "Ignored" or mutant.get("static")):
        return None
    if status in {"CompileError", "Ignored"}:
        return {}
    ids = set(mutant.get("killedBy") or mutant.get("coveredBy") or [])
    files = [file for file, of in report.get("testFiles", {}).items() if ids & {test["id"] for test in of["tests"]}]
    return {file: tried[file] for file in files if file in tried} or tried


def timed(path: Path, lines: int, seconds: float) -> None:
    """Notes how long a piece took, and how many changed lines it was the first to look at."""
    with path.open("a", encoding="utf-8") as file:
        file.write(f"{lines} {seconds:.1f}\n")


def per_line(path: Path) -> float | None:
    """How many seconds a changed line took in the last pieces that ended here; None when they looked at none."""
    pieces = [row.split() for row in path.read_text(encoding="utf-8").splitlines()[-LATEST:]] if path.is_file() else []
    lines = sum(int(row[0]) for row in pieces)
    return sum(float(row[1]) for row in pieces) / lines if lines else None
