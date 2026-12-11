"""After an agent opens a pull request, it is told to ask the owner whether Claude reviews it."""

from __future__ import annotations

import pr_review
from parsing import Json, parse_json

LINK = "https://github.com/acme/vikha/pull/17\n"


def bash(command: str, response: Json) -> dict[str, Json]:
    return {"tool_name": "Bash", "tool_input": {"command": command}, "tool_response": response}


def note_of(answer: str | None) -> str:
    hook = parse_json(answer or "{}")
    assert isinstance(hook, dict), answer
    said = hook.get("hookSpecificOutput")
    assert isinstance(said, dict), hook
    assert said.get("hookEventName") == "PostToolUse", said
    note = said.get("additionalContext")
    return note if isinstance(note, str) else ""


def test_an_opened_pull_request_brings_the_question_with_its_number() -> None:
    note = note_of(pr_review.decide(bash("gh pr create --fill", {"stdout": LINK, "stderr": ""})))
    assert note.startswith("Pull request #17 is open. Ask the owner now through AskUserQuestion")
    assert "`/code-review ultra 17 --post`" in note
    assert note.endswith("Never start a review yourself.")
    assert note_of(pr_review.decide(bash("cd web && gh  pr   create -t x", LINK))).startswith("Pull request #17")


def test_any_other_call_says_nothing() -> None:
    assert pr_review.decide(bash("gh pr view 17", {"stdout": LINK})) is None
    assert pr_review.decide(bash("gh pr create --fill", {"stdout": "aborted\n"})) is None
    assert pr_review.decide(bash("gh pr create --fill", 42)) is None
    assert pr_review.decide(bash("gh pr create --fill", {"stdout": None})) is None
    assert pr_review.decide({"tool_name": "Read", "tool_input": {"file_path": "x"}}) is None
