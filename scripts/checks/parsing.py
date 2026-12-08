"""Parsing that fails out loud: each parser returns the value, or an `Unparsed` that says why it is not one.

A caller decides what a failure means (a hook lets a malformed call through, a scan skips a binary file) without a
try block that drops the error: the failure is a value of its own type (`scripts/checks/swallowed.py`). Standard
library only: git's hook and GitHub Actions run the scripts that import this on the system's python3.
"""

from __future__ import annotations

import json
import shlex
from dataclasses import dataclass


@dataclass(frozen=True)
class Unparsed:
    """Input that did not parse, with the parser's reason: an explicit failure instead of a swallowed error."""

    reason: str


def parse_json(text: str) -> object | Unparsed:
    """The JSON document in `text`, or why it is not one."""
    try:
        document: object = json.loads(text)
    except json.JSONDecodeError as error:
        return Unparsed(f"not JSON: {error.msg} at {error.pos}")
    return document


def shell_words(text: str) -> list[str] | Unparsed:
    """`text` split into words as a POSIX shell would, or why it does not split (an open quote)."""
    try:
        return shlex.split(text)
    except ValueError as error:
        return Unparsed(f"not shell words: {error}")


def decode(data: bytes) -> str | Unparsed:
    """`data` as UTF-8 text, or why it is not (a binary file)."""
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError as error:
        return Unparsed(f"not UTF-8: {error.reason}")
