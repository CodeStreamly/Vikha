# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The pages that say what Vikha does: each stands in the menu and on its hub, is short, and leads to what is there."""

from __future__ import annotations

import json
from pathlib import Path

import docs_site
import known_issues
import product_pages
import pytest
from parsing import Json

STATES = {1: "Backlog", 2: "Done"}
TOP = product_pages.TOP
HUB = "Docs/Product/rent.md"
PAGE = "Docs/Product/rent/late.md"
SOURCE = "https://github.com/CodeStreamly/Vikha/blob/main"
HEAD = "---\ntitle: 'Rent'\ndescription: 'What is paid.'\n---\n\n"
TREE: dict[str, str] = {
    TOP: f"{HEAD}- [Rent](Product/rent.md)\n",
    HUB: f"{HEAD}- [Late](rent/late.md#when)\n\n## Not built yet\n\n- Invoices (#1)\n",
    PAGE: f"{HEAD}[The rule]({SOURCE}/rule.ts), [the site](https://example.com/gone.md), [here](#when)\n",
    "rule.ts": "",
}


def board(_root: Path) -> dict[int, str]:
    return STATES


def no_board(_root: Path) -> None:
    return None


def make_site(root: Path, changed: dict[str, str | None], rent: Json = None) -> Path:
    """A site with one area; `changed` replaces a file's text, or leaves the file out with None."""
    usual: Json = {"group": "Rent", "root": "Docs/Product/rent", "pages": ["Docs/Product/rent/late"]}
    groups: Json = [{"group": "What Vikha does", "root": "Docs/Product", "pages": [rent or usual]}]
    config: Json = {"navigation": {"groups": groups}}
    (root / "docs.json").write_text(json.dumps(config))
    for name in TREE.keys() | changed.keys():
        text = changed[name] if name in changed else TREE[name]
        if text is not None:
            (root / name).parent.mkdir(parents=True, exist_ok=True)
            (root / name).write_text(text)
    return root


@pytest.fixture(autouse=True)
def _board(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(known_issues, "board_states", board)


def test_ac5_a_whole_tree_passes(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert docs_site.main(make_site(tmp_path, {})) == 0
    assert capsys.readouterr().out == "3 pages and 0 imported files build as MDX\n"


@pytest.mark.parametrize(
    "fault",
    [
        ({PAGE: "Text.\n"}, f"{PAGE}: has no title in its front matter"),
        ({PAGE: "---\ntitle: 'Late'\ndescription: ''\n---\n"}, f"{PAGE}: has no description in its front matter"),
        ({PAGE: HEAD + "a\n" * 36}, f"{PAGE}: 41 lines, over 40: split it by question"),
        ({HUB: HEAD}, f"{PAGE}: {HUB}, its hub, does not link to it"),
        ({TOP: HEAD}, f"{HUB}: {TOP}, its hub, does not link to it"),
        ({"rule.ts": None}, f"{PAGE}: leads to rule.ts, which is not there"),
        ({PAGE: f"{HEAD}[Far](../../far.md)\n"}, f"{PAGE}: leads to Docs/far.md, which is not there"),
        ({PAGE: f"{HEAD}## Not yet\n\n- Files (#2)\n"}, f"{PAGE}: «Not yet» #2 is closed: say what works now"),
        ({PAGE: f"{HEAD}## Not yet\n\n- Files (#3)\n"}, f"{PAGE}: «Not yet» #3 is not on the board"),
        ({PAGE: f"{HEAD}## Not yet\n\n- Files\n"}, f"{PAGE}: «Not yet» names no issue: - Files"),
        ({"Docs/Product/lost.md": HEAD}, "Docs/Product/lost.md: not in the navigation of docs.json"),
    ],
)
def test_ac5_a_page_with_a_fault_is_named_with_its_reason(
    fault: tuple[dict[str, str | None], str], tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    changed, finding = fault
    assert docs_site.main(make_site(tmp_path, changed)) == 1
    assert finding in capsys.readouterr().err.splitlines()


def test_ac5_forty_lines_and_a_closed_issue_elsewhere_on_the_page_pass(tmp_path: Path) -> None:
    text = f"{HEAD}## Not yet\n\n- Files (#1)\n\n## Before\n\n- Dates (#2)\n"
    assert docs_site.main(make_site(tmp_path, {PAGE: text + "a\n" * (40 - text.count("\n"))})) == 0


def test_ac4_an_area_whose_group_does_not_open_at_its_hub_fails(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    listed: Json = {"group": "Rent", "pages": ["Docs/Product/rent", "Docs/Product/rent/late"]}
    assert docs_site.main(make_site(tmp_path, {}, listed)) == 1
    assert capsys.readouterr().err.splitlines() == [f"{HUB}: a hub, but not the root of a group in docs.json"]


def test_ac5_a_board_nobody_can_read_fails(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(known_issues, "board_states", no_board)
    assert docs_site.main(make_site(tmp_path, {})) == 1
    assert capsys.readouterr().err.splitlines() == [known_issues.UNREAD]
