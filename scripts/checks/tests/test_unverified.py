"""Unchecked points need a reason on the same point; quotes are not admissions; waiting on others is no reason."""

from __future__ import annotations

import pytest
import unverified


def ru(escaped: str) -> str:
    """Russian text spelled as escapes: the repository's sources are English only."""
    return escaped.encode("ascii").decode("unicode_escape")


def test_a_point_without_a_reason_is_a_loose_end() -> None:
    answer = (
        "Verified: tests.\nNot verified: the page in Chrome; only the owner can open his bank; tried docker: error 500"
    )
    assert unverified.loose_ends(answer) == ["the page in Chrome"]


def test_each_list_item_under_the_section_is_a_point() -> None:
    answer = "Not verified:\n- the page in Chrome\n* tried: error 403\n1. the owner said not to deploy\n\n- done item"
    assert unverified.loose_ends(answer) == ["the page in Chrome"]
    assert unverified.loose_ends("Not verified:\n- a\n# Next\n- b") == ["a"]
    assert unverified.loose_ends("Not verified: a\nplain text after\n- not a point") == ["a"]


def test_waiting_on_another_agent_is_no_reason() -> None:
    waiting = "the VK-16 agent is still running"
    assert unverified.loose_ends(f"Not verified: {waiting}") == [waiting]
    assert unverified.loose_ends("Not verified: the import, tried: error 403") == []


def test_an_admission_outside_the_section_counts_too() -> None:
    assert unverified.loose_ends("I did not check the migration.") == ["I did not check the migration."]
    assert unverified.loose_ends('He wrote "did not check" in the log.') == []


def test_reasons_in_russian() -> None:
    reason = ru(
        r"\u041d\u0435 \u043f\u0440\u043e\u0432\u0435\u0440\u0435\u043d\u043e: \u0442\u0432\u043e\u0451 \u0434\u0430"
    )
    assert unverified.loose_ends(reason) == []
    left = ru(
        r"\u041d\u0435 \u043f\u0440\u043e\u0432\u0435\u0440\u0435\u043d\u043e: \u0441\u0442\u0440\u0430\u043d\u0438\u0446\u0430"
    )
    assert len(unverified.loose_ends(left)) == 1


def test_what_a_hook_did_not_check_is_no_admission_of_the_agent() -> None:
    hook, did_not = unverified.CHECKERS_RU[0], bytes.fromhex("d0bdd0b520d0bfd180d0bed0b2d0b5d180d18fd0bb").decode()
    assert unverified.loose_ends(f"Before, not one {hook} {did_not} the commit.") == []
    assert unverified.loose_ends(f"The script {did_not} it.") == []
    run, admission = unverified.CHECKERS_RU[-2], unverified.CHECKERS_RU[-1]
    did = bytes.fromhex("d0bdd0b520d0bfd180d0bed0b2d0b5d180d0b8d0bb").decode()
    assert unverified.loose_ends(f"A commit is refused until a full {run} {did} this tree.") == []
    assert unverified.loose_ends(f"No longer read as my {admission}, that I {did} something.") == []
    assert unverified.loose_ends(f"Refused until the run {did} it.") == []
    assert unverified.loose_ends(f"I {did_not} the page.") == [f"I {did_not} the page."]


NOT_CHECKED_RU = bytes.fromhex("d09dd0b520d0bfd180d0bed0b2d0b5d180d0b5d0bdd0be").decode()  # "Not checked" in Russian


@pytest.mark.parametrize(
    "answer",
    [
        f"{NOT_CHECKED_RU}: {unverified.NOTHING_RU}.",
        f"**{NOT_CHECKED_RU}:** {unverified.NOTHING_RU}",
        "Not verified: none",
    ],
)
def test_a_section_that_lists_nothing_has_no_loose_end(answer: str) -> None:
    assert unverified.loose_ends(answer) == []


def test_at_most_three() -> None:
    assert len(unverified.loose_ends("Not verified: a; b; c; d; e")) == 3


def test_a_section_in_the_middle_of_a_line() -> None:
    assert unverified.loose_ends("All green. Not verified: the page") == ["the page"]
    assert unverified.loose_ends("I have not verified it, tried: error 404") == []


def test_a_relayed_gap_is_not_an_admission() -> None:
    assert unverified.loose_ends("The other session says its files are not checked yet.") == []
    assert unverified.loose_ends("It wrote that the backups were not verified.") == []
    assert unverified.loose_ends("I have not checked the backups.") == ["I have not checked the backups."]
    assert unverified.loose_ends("I haven't verified the totals.") == ["I haven't verified the totals."]
