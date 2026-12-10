"""A defect found is fixed or marked in the same turn: an answer that offers the fix instead goes back."""

from __future__ import annotations

import offers
import pytest


def ru(escaped: str) -> str:
    """Russian text spelled as escapes: the repository's sources are English only."""
    return escaped.encode("ascii").decode("unicode_escape")


@pytest.mark.parametrize(
    "answer",
    [
        "The parser drops a field. Say the word and I'll fix it.",
        "Found a race in the cache. Shall I fix it?",
        "Do you want me to patch the adapter?",
        "Would you like me to fix the test as well?",
        "Let me know if you want me to correct the migration.",
        "I can fix this now if you agree.",
        "The import is unused. Fix it?",
        ru(
            r"\u041d\u0430\u0448\u0451\u043b \u043e\u0448\u0438\u0431\u043a\u0443. \u0418\u0441\u043f\u0440\u0430\u0432\u0438\u0442\u044c?"
        ),
        ru(
            r"\u041c\u043e\u0433\u0443 \u0438\u0441\u043f\u0440\u0430\u0432\u0438\u0442\u044c, \u0435\u0441\u043b\u0438 \u0445\u043e\u0447\u0435\u0448\u044c."
        ),
        ru(
            r"\u0425\u043e\u0447\u0435\u0448\u044c, \u044f \u043f\u043e\u0447\u0438\u043d\u044e \u0442\u0435\u0441\u0442."
        ),
        ru(
            r"\u0421\u043a\u0430\u0436\u0438 \u0441\u043b\u043e\u0432\u043e, \u0438 \u044f \u0438\u0441\u043f\u0440\u0430\u0432\u043b\u044e."
        ),
        ru(
            r"\u0415\u0441\u043b\u0438 \u043d\u0443\u0436\u043d\u043e, \u043f\u043e\u043f\u0440\u0430\u0432\u043b\u044e \u0442\u043e\u0436\u0435."
        ),
        "The cache leaks. Fix it on your word.",
        "I will clean it up when you say.",
        ru(  # "On your word I will fix it."
            r"\u041f\u043e \u0432\u0430\u0448\u0435\u043c\u0443 \u0441\u043b\u043e\u0432\u0443 \u0438\u0441\u043f\u0440\u0430\u0432\u043b\u044e."
        ),
        ru(  # "When you say, I will finish it."
            r"\u041a\u043e\u0433\u0434\u0430 \u0441\u043a\u0430\u0436\u0435\u0442\u0435, \u0434\u043e\u0434\u0435\u043b\u0430\u044e."
        ),
        ru(  # "The holes can be closed in two ways."
            r"\u0417\u0430\u043a\u0440\u044b\u0442\u044c \u0434\u044b\u0440\u044b \u043c\u043e\u0436\u043d\u043e \u0434\u0432\u0443\u043c\u044f \u0441\u043f\u043e\u0441\u043e\u0431\u0430\u043c\u0438."
        ),
    ],
)
def test_an_offer_to_fix_is_found(answer: str) -> None:
    assert len(offers.fix_offers(answer)) == 1


@pytest.mark.parametrize(
    "answer",
    [
        "Fixed: the parser keeps the field (test_parser.py::test_keeps_the_field, red before, green after).",
        "Marked: apps/gantt/web/src/x.ts:12 @knownIssue perf - the scan is quadratic.",
        'He wrote "shall I fix it?" in the task, quoted.',
        ru(r"\u0418\u0441\u043f\u0440\u0430\u0432\u0438\u043b \u043e\u0448\u0438\u0431\u043a\u0443 \u0432 parsing.py."),
        "When you say stop, the hook lets the answer end.",  # a deferral word with no fix next to it
        ru(  # "Done on your word: the key is in the settings."
            r"\u0421\u0434\u0435\u043b\u0430\u043b \u043f\u043e \u0442\u0432\u043e\u0435\u043c\u0443 \u0441\u043b\u043e\u0432\u0443: "
            r"\u043a\u043b\u044e\u0447 \u0432 \u043d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0430\u0445."
        ),
    ],
)
def test_a_fix_made_or_marked_passes(answer: str) -> None:
    assert offers.fix_offers(answer) == []


def test_at_most_three() -> None:
    assert len(offers.fix_offers("Fix it?\nFix that?\nFix this?\nFix them?")) == 3
