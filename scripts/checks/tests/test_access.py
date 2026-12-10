"""A claim of no access stands only on a call of this answer that failed."""

from __future__ import annotations

from pathlib import Path

import access
import nudges
import unverified
from test_answer_checks import owner, result, transcript, used
from this_answer import calls

CLAIM = "I have no access to the Acme board."


def failing(tmp_path: Path, content: str, *, error: bool = False) -> Path:
    block = result("a", content)
    if error:
        block["message"] = {
            "content": [{"type": "tool_result", "tool_use_id": "a", "content": content, "is_error": True}]
        }
    return transcript(tmp_path / "t.jsonl", owner("look"), used("a", "Bash", {"command": "curl acme.example"}), block)


def test_a_claim_with_a_failed_call_passes(tmp_path: Path) -> None:
    assert access.untried(CLAIM, failing(tmp_path, "HTTP 403 Forbidden")) is None
    assert access.untried(CLAIM, failing(tmp_path, "boom", error=True)) is None
    assert calls(failing(tmp_path, "Not Found"))[0].failed


def test_a_claim_with_no_failed_call_is_nudged(tmp_path: Path) -> None:
    nudge = access.untried(CLAIM, failing(tmp_path, "200 OK"))
    assert nudge is not None
    assert "no call in this answer failed" in nudge
    assert "200 OK" not in nudge
    assert (
        access.untried(
            "\u043d\u0435\u0442 \u0434\u043e\u0441\u0442\u0443\u043f\u0430 \u043a \u0434\u043e\u0441\u043a\u0435", None
        )
        is not None
    )
    assert any("out of reach" in found for found in nudges.nudges("The board is unavailable."))


def test_a_quoted_word_or_no_claim_passes(tmp_path: Path) -> None:
    log = failing(tmp_path, "200 OK")
    assert access.untried('The hook now catches "no access" claims.', log) is None
    assert access.untried("Read the board; all good.", log) is None


def test_a_refusal_counts_as_a_reason_only_after_a_failed_call() -> None:
    answer = "Not verified: the Acme board, no access"
    assert unverified.loose_ends(answer) == ["the Acme board, no access"]
    assert unverified.loose_ends(answer, failed=True) == []
