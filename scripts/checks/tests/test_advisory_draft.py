# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""An agent files a security hole as a private draft advisory, and the script can do nothing else."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import advisory_draft
import pytest
from parsing import parse_json

GHSA = "GHSA-abcd-efgh-ijkl"
URL = "https://example.invalid/advisories/GHSA-abcd-efgh-ijkl"
TEXT = """# The tracker's address check can be passed by a name that resolves twice
severity: high

The check resolves the name, and the sender resolves it again.

1. Serve a name that answers a public address once and a private one next.
"""


def answer(**fields: str) -> str:
    """GitHub's answer to the create call: a draft with its id and address, unless a field says otherwise."""
    made: dict[str, str] = {"ghsa_id": GHSA, "html_url": URL, "state": "draft", **fields}
    return json.dumps(made)


class FakeGh:
    """`gh` that answers each call as given and records the arguments and the input of every call."""

    def __init__(self, *, code: int = 0, out: str = "") -> None:
        self.code = code
        self.out = out or answer()
        self.calls: list[tuple[list[str], str]] = []

    def __call__(self, args: list[str], given: str) -> subprocess.CompletedProcess[str]:
        self.calls.append((args, given))
        return subprocess.CompletedProcess(["gh", *args], self.code, self.out, "HTTP 403: Must have admin rights")


def write(tmp_path: Path, text: str) -> Path:
    """The advisory's file, as an agent writes it."""
    path = tmp_path / "advisory.md"
    path.write_text(text, encoding="utf-8")
    return path


def test_a_draft_is_created_private_with_the_summary_severity_and_description_and_nothing_else(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    gh = FakeGh()
    assert advisory_draft.draft(write(tmp_path, TEXT), gh) == 0
    [(args, given)] = gh.calls
    assert args == ["api", "--method", "POST", "repos/CodeStreamly/Vikha/security-advisories", "--input", "-"]
    assert parse_json(given) == {
        "summary": "The tracker's address check can be passed by a name that resolves twice",
        "description": "The check resolves the name, and the sender resolves it again.\n\n"
        "1. Serve a name that answers a public address once and a private one next.",
        "severity": "high",
        "vulnerabilities": [{"package": {"ecosystem": "other", "name": "vikha"}}],
    }
    assert capsys.readouterr().out == f"Draft advisory {GHSA}, private until the owner publishes it: {URL}\n"


@pytest.mark.parametrize(
    "case",
    [
        ("The check resolves twice.\nseverity: high\n\nbody\n", "its first line is `# <summary>`"),
        ("# \nseverity: high\n\nbody\n", "its first line is `# <summary>`"),
        ("# A hole\nseverity: urgent\n\nbody\n", "its second line is `severity: low|medium|high|critical`"),
        ("# A hole\n\nbody\n", "its second line is `severity: low|medium|high|critical`"),
        ("# A hole", "its second line is `severity: low|medium|high|critical`"),
        ("# A hole\nseverity: low\n\n  \n", "a description follows the severity"),
        ("# A hole\nseverity: low\n", "a description follows the severity"),
    ],
)
def test_a_file_out_of_shape_is_refused_before_anything_is_sent(
    tmp_path: Path, capsys: pytest.CaptureFixture[str], case: tuple[str, str]
) -> None:
    text, why = case
    gh = FakeGh()
    assert advisory_draft.draft(write(tmp_path, text), gh) == 1
    assert gh.calls == []
    assert capsys.readouterr().err == f"advisory: {why}\n"


def test_a_missing_file_is_refused(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    gh = FakeGh()
    assert advisory_draft.draft(tmp_path / "none.md", gh) == 1
    assert gh.calls == []
    assert capsys.readouterr().err == f"advisory: no file at {tmp_path / 'none.md'}\n"


def test_a_refusal_from_github_is_said_and_fails(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert advisory_draft.draft(write(tmp_path, TEXT), FakeGh(code=1)) == 1
    assert capsys.readouterr().err == "advisory: GitHub refused the draft: HTTP 403: Must have admin rights\n"


@pytest.mark.parametrize("out", ["not json", "[]", '{"ghsa_id": "GHSA-x", "state": "draft"}', '{"html_url": "x"}'])
def test_an_answer_without_the_draft_s_id_and_address_fails(
    tmp_path: Path, capsys: pytest.CaptureFixture[str], out: str
) -> None:
    assert advisory_draft.draft(write(tmp_path, TEXT), FakeGh(out=out)) == 1
    assert capsys.readouterr().err == "advisory: GitHub's answer names no draft advisory\n"


def test_an_advisory_github_made_other_than_a_draft_is_said_and_fails(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    assert advisory_draft.draft(write(tmp_path, TEXT), FakeGh(out=answer(state="published"))) == 1
    assert capsys.readouterr().err == f"advisory: GitHub made {GHSA} published, not a draft: {URL}\n"


def test_the_command_takes_exactly_one_file(capsys: pytest.CaptureFixture[str]) -> None:
    assert advisory_draft.main([]) == 2
    assert advisory_draft.main(["a.md", "b.md"]) == 2
    assert capsys.readouterr().err == "usage: .venv/bin/python scripts/checks/advisory_draft.py <file> | --list\n" * 2


def test_the_command_sends_the_body_to_gh_on_its_input(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[tuple[list[str], object]] = []

    def run(call: list[str], **options: object) -> subprocess.CompletedProcess[str]:
        seen.append((call, options.get("input")))
        return subprocess.CompletedProcess(call, 0, answer(), "")

    monkeypatch.setattr(subprocess, "run", run)
    assert advisory_draft.main([str(write(tmp_path, TEXT))]) == 0
    [(call, given)] = seen
    assert call == ["gh", "api", "--method", "POST", "repos/CodeStreamly/Vikha/security-advisories", "--input", "-"]
    sent = parse_json(given) if isinstance(given, str) else None
    assert isinstance(sent, dict)
    assert sent.get("severity") == "high"


def test_the_drafts_are_listed_by_their_id_severity_and_summary(capsys: pytest.CaptureFixture[str]) -> None:
    drafts: list[dict[str, str]] = [
        {"ghsa_id": GHSA, "severity": "high", "summary": "A receipt's file is served to anyone"},
        {"ghsa_id": "GHSA-mnop-qrst-uvwx", "severity": "low", "summary": "A name is echoed unescaped"},
    ]
    gh = FakeGh(out=json.dumps(drafts))
    assert advisory_draft.listed(gh) == 0
    assert gh.calls == [
        (["api", "--method", "GET", "repos/CodeStreamly/Vikha/security-advisories?state=draft&per_page=100"], "")
    ]
    assert capsys.readouterr().out == (
        f"{GHSA} high A receipt's file is served to anyone\nGHSA-mnop-qrst-uvwx low A name is echoed unescaped\n"
    )


def test_no_draft_is_said(capsys: pytest.CaptureFixture[str]) -> None:
    assert advisory_draft.listed(FakeGh(out="[]")) == 0
    assert capsys.readouterr().out == "No draft advisory: no security hole waits on a fix.\n"


def test_a_refused_list_is_said_and_fails(capsys: pytest.CaptureFixture[str]) -> None:
    assert advisory_draft.listed(FakeGh(code=1)) == 1
    assert capsys.readouterr().err == "advisory: GitHub refused the list: HTTP 403: Must have admin rights\n"


@pytest.mark.parametrize("out", ["not json", "{}", '[{"ghsa_id": "GHSA-x"}]', "[1]"])
def test_a_list_out_of_shape_fails(capsys: pytest.CaptureFixture[str], out: str) -> None:
    assert advisory_draft.listed(FakeGh(out=out)) == 1
    assert capsys.readouterr().err == "advisory: GitHub's answer is not a list of advisories\n"


def test_the_command_lists_with_its_flag(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    def run(call: list[str], **options: object) -> subprocess.CompletedProcess[str]:
        return subprocess.CompletedProcess(call, 0, "[]", "")

    monkeypatch.setattr(subprocess, "run", run)
    assert advisory_draft.main(["--list"]) == 0
    assert capsys.readouterr().out == "No draft advisory: no security hole waits on a fix.\n"
