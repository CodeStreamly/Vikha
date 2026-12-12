"""The shared core's guard manifest hashes the same files Vikha guards, into the owner's approvals file.

`[guards]` in `.claude/agents-core.toml` is what the core's `guard_manifest.py` hashes, and the stage `guards` runs
that check; `guarded.GUARDS` is what Vikha's hooks protect. They are one list: a guard the hooks protect but the
record does not hash could change unseen.
"""

from __future__ import annotations

from typing import NotRequired, TypedDict

from guarded import APPROVALS, GUARDS, PLUGIN_SETTINGS
from parsing import Unparsed, parse_toml
from pydantic import TypeAdapter
from repo import ROOT


class Guards(TypedDict):
    files: list[str]
    store: str
    skip: NotRequired[list[str]]


class PluginSettings(TypedDict):
    guards: Guards


def plugin_guards() -> Guards:
    document = parse_toml((ROOT / PLUGIN_SETTINGS).read_text(encoding="utf-8"))
    assert not isinstance(document, Unparsed), document
    return TypeAdapter(PluginSettings).validate_python(document)["guards"]


def test_the_core_hashes_exactly_the_files_the_hooks_guard() -> None:
    assert plugin_guards()["files"] == list(GUARDS)


def test_the_hashes_live_in_the_owners_approvals_file() -> None:
    assert plugin_guards()["store"] == APPROVALS


def test_only_strykers_temporary_copies_and_the_owners_bin_are_skipped() -> None:
    assert plugin_guards().get("skip", []) == ["**/.stryker-tmp/**", "_to_delete/**"]
