# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Parsing that fails out loud, and the one place where untyped data becomes typed.

Each parser returns the value, or an `Unparsed` that says why it is not one: a caller decides what a failure means
(a hook lets a malformed call through, a scan skips a binary file) without a try block that drops the error
(`scripts/checks/swallowed.py`).

This is the only module of `scripts/checks/` that mypy lets touch `Any` (`pyproject.toml`, `[[tool.mypy.overrides]]`):
`json.loads` and `tomllib.loads` return `Any`, and typeshed types a regular expression's group `str | Any`. Here they
become `Json` (a recursive union that `isinstance` narrows without `Any`) and `str`; every other script reads them
through these functions. Standard library only: GitHub Actions runs `commit_message.py`, which imports this, on the
runner's own python3.
"""

from __future__ import annotations

import json
import re
import shlex
import sys
import tomllib
from collections.abc import Callable
from dataclasses import dataclass

type Json = dict[str, Json] | list[Json] | str | int | float | bool | None


@dataclass(frozen=True)
class Unparsed:
    """Input that did not parse, with the parser's reason: an explicit failure instead of a swallowed error."""

    reason: str


def parse_json(text: str) -> Json | Unparsed:
    """The JSON document in `text`, or why it is not one."""
    try:
        document: Json = json.loads(text)
    except json.JSONDecodeError as error:
        return Unparsed(f"not JSON: {error.msg} at {error.pos}")
    return document


def shell_words(text: str) -> list[str] | Unparsed:
    """`text` split into words as a POSIX shell would, or why it does not split (an open quote)."""
    try:
        return shlex.split(text)
    except ValueError as error:
        return Unparsed(f"not shell words: {error}")


def shell_tokens(text: str) -> list[str] | Unparsed:
    """`text` split as a shell reads it, with `;`, `&&`, `|`, `>`, `(` and the like as tokens of their own."""
    lexer = shlex.shlex(text, posix=True, punctuation_chars=True)
    lexer.whitespace_split = True
    try:
        return list(lexer)
    except ValueError as error:
        return Unparsed(f"not shell words: {error}")


def decode(data: bytes) -> str | Unparsed:
    """`data` as UTF-8 text, or why it is not (a binary file)."""
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError as error:
        return Unparsed(f"not UTF-8: {error.reason}")


def parse_toml(text: str) -> dict[str, Json] | Unparsed:
    """The TOML document in `text` (dates as their text), or why it is not one."""
    try:
        document: dict[str, Json] = tomllib.loads(text)
    except tomllib.TOMLDecodeError as error:
        return Unparsed(f"not TOML: {error}")
    return document


def group(match: re.Match[str], index: int | str = 1) -> str:
    """One group of a match as text: an empty string for a group that did not take part."""
    found: str | None = match.group(index)
    return found or ""


def groups(pattern: re.Pattern[str], text: str) -> list[tuple[str, ...]]:
    """Every match's groups, as text, in order (`re.findall` with a typed answer)."""
    found: list[tuple[str, ...]] = []
    for match in pattern.finditer(text):
        parts: tuple[str | None, ...] = match.groups()
        found.append(tuple(part or "" for part in parts))
    return found


def firsts(pattern: re.Pattern[str], text: str) -> list[str]:
    """The first group of every match (the whole match for a pattern without groups)."""
    return [group(match, 1 if pattern.groups else 0) for match in pattern.finditer(text)]


def substitute(pattern: re.Pattern[str], text: str, replace: Callable[[str], str]) -> str:
    """`text` with each match replaced by what `replace` makes of the matched text."""
    return pattern.sub(lambda match: replace(group(match, 0)), text)


def stdin_text() -> str:
    """All of standard input (typeshed types `sys.stdin` as possibly `Any`)."""
    text: str = sys.stdin.read()
    return text


def interactive() -> bool:
    """Do standard input and output both belong to a terminal (a person typing, not a pipe)?"""
    reads: bool = sys.stdin.isatty()
    writes: bool = sys.stdout.isatty()
    return reads and writes


def deny(reason: str) -> str:
    """A PreToolUse answer that refuses the call, with the reason the agent reads."""
    return decision("deny", reason)


def ask(reason: str) -> str:
    """A PreToolUse answer that puts the call to the person (the permission prompt), with the reason he reads; in
    auto mode too the prompt decides, not the classifier."""
    return decision("ask", reason)


def decision(kind: str, reason: str) -> str:
    """A PreToolUse answer with its permission decision (`deny`, `ask`) and the reason."""
    output: Json = {"hookEventName": "PreToolUse", "permissionDecision": kind, "permissionDecisionReason": reason}
    answer: Json = {"hookSpecificOutput": output}
    return json.dumps(answer)


def context(event_name: str, text: str) -> str:
    """An answer that adds `text` to what the agent reads right after the call."""
    answer: Json = {"hookSpecificOutput": {"hookEventName": event_name, "additionalContext": text}}
    return json.dumps(answer)


def count(pattern: re.Pattern[str], text: str) -> int:
    """How many times `pattern` matches in `text`."""
    return sum(1 for _ in pattern.finditer(text))
