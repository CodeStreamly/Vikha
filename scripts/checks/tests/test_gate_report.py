# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The run's report: one line per stage, a package's stages grouped, the closing line and report.json for agents."""

from __future__ import annotations

from pathlib import Path

import gate_report
import pytest
from gate_report import Stage, View
from gitrepo import new_repo
from parsing import parse_json
from programs import held_inside

PLAIN = View(agent=False, colored=False)
AGENT = View(agent=True, colored=False)
RUFF = "a.py:3:1: F401 [*] `os` imported but unused\nFound 1 error.\n"


@pytest.fixture(name="logs")
def run_folder(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """The run's folder in a temporary copy of the repository's top."""
    folder = tmp_path / ".quality-reports"
    folder.mkdir()
    monkeypatch.setattr(gate_report, "ROOT", tmp_path)
    monkeypatch.setattr(gate_report, "LOGS", folder)
    monkeypatch.setattr(gate_report, "RUN", folder / "run.tsv")
    return folder


def fake_git(_root: Path, *arguments: str) -> str:
    """HEAD is `abc`; two paths differ from it."""
    return "abc" if arguments[0] == "rev-parse" else " M x\n?? y"


def write(logs: Path, name: str, text: str) -> None:
    (logs / f"{name.replace(':', '-')}.log").write_text(text, encoding="utf-8")


def test_an_agent_is_known_by_the_variables_std_env_reads() -> None:
    assert gate_report.agent_runs({"CLAUDECODE": "1"}) is True
    assert gate_report.agent_runs({"AI_AGENT": "codex"}) is True
    assert gate_report.agent_runs({"CURSOR_AGENT": "1"}) is True
    assert gate_report.agent_runs({"CLAUDECODE": "1", "VIKHA_REPORT": "full"}) is False
    assert gate_report.agent_runs({"TERM": "xterm"}) is False


def test_a_stage_says_its_counts_and_a_failed_one_how_to_run_it_again(logs: Path) -> None:
    write(logs, "ruff", RUFF)
    write(logs, "catalog", "0 dependencies outside the catalogs\n")
    assert gate_report.block([Stage("catalog", 0, 1)], PLAIN) == [
        "  ✔ catalog                     1s  (0 outside the catalogs)"
    ]
    assert gate_report.block([Stage("ruff", 1, 2)], PLAIN) == [
        "  ✘ ruff                        2s  exit 1  (1 errors)",
        "      → a.py:3:1: F401 [*] `os` imported but unused",
        "      → Found 1 error.",
        "      log: .quality-reports/ruff.log · rerun: bash scripts/quality.sh ruff",
    ]


def test_a_package_s_stages_are_one_group_with_its_tally(logs: Path) -> None:
    write(logs, "web:lint", "6 files linted, 0 problems\n")
    write(logs, "web:test", "ℹ tests 9\nℹ fail 0\n")
    stages = [Stage("web:lint", 0, 2), Stage("web:test", 0, 5)]
    assert gate_report.block(stages, PLAIN) == [
        "  ✔ web                         7s  2/2 green · slowest web:test 5s",
        "      ✔ 1/2 web:lint                2s  (0 problems · 6 files checked)",
        "      ✔ 2/2 web:test                5s  (0 failed · 9 tests checked)",
    ]


def test_an_agent_sees_only_what_failed(logs: Path) -> None:
    write(logs, "web:lint", "6 files linted, 2 problems\nsrc/a.ts:4:2  error  x  no-floating-promises\n")
    stages = [Stage("web:lint", 1, 2), Stage("web:test", 0, 5)]
    assert gate_report.block(stages, AGENT) == [
        "  ✘ web                         7s  1/2 green · slowest web:test 5s",
        "      ✘ 1/2 web:lint                2s  exit 1  (2 problems · 6 files checked)",
        "          → src/a.ts:4:2  error  x  no-floating-promises",
        "          log: .quality-reports/web-lint.log · rerun: bash scripts/quality.sh web:lint",
    ]
    assert gate_report.block([Stage("web:test", 0, 5), Stage("web:build", 0, 1)], AGENT) == []
    assert gate_report.block([Stage("catalog", 0, 1)], AGENT) == []


def test_colors_mark_green_and_red_on_a_terminal() -> None:
    shown = View(agent=False, colored=True)
    assert shown.mark(passed=True) == "\x1b[32m✔\x1b[0m"
    assert shown.paint("2 failed", passed=False) == "\x1b[31m2 failed\x1b[0m"


def test_a_group_is_shown_once_its_last_stage_ends() -> None:
    run = [Stage("ruff", 0, 1), Stage("web:lint", 0, 2), Stage("web:test", 0, 3)]
    assert gate_report.ended(run[:2], "web:test") == []
    assert gate_report.ended(run, "domain:lint") == run[1:]
    assert gate_report.ended(run[:1], "web:lint") == run[:1]
    assert gate_report.ended([Stage("web", 0, 1)], "web:lint") == [Stage("web", 0, 1)]


def test_a_finding_is_read_from_the_tools_lines() -> None:
    assert gate_report.finding("a.py:3:1: F401 [*] `os` imported but unused") == {
        "path": "a.py",
        "line": 3,
        "col": 1,
        "rule": "F401",
        "message": "F401 [*] `os` imported but unused",
    }
    assert gate_report.finding("src/b.ts(9,2): error TS2345: y") == {
        "path": "src/b.ts",
        "line": 9,
        "col": 2,
        "rule": "TS2345",
        "message": "error TS2345: y",
    }
    assert gate_report.finding("apps/a.ts:12: a function of 52 lines")["col"] is None
    assert gate_report.finding(" --> scripts/a.py:1:8")["path"] == "scripts/a.py"  # ruff's default, two-line form
    assert gate_report.finding("src/a.ts:4:2  error  x  no-floating-promises")["rule"] == "no-floating-promises"
    assert gate_report.finding("  Found 1 error.") == {
        "path": None,
        "line": None,
        "col": None,
        "rule": None,
        "message": "Found 1 error.",
    }


def test_the_report_names_every_stage_and_details_the_failed_ones(logs: Path) -> None:
    write(logs, "ruff", RUFF)
    data = gate_report.report([Stage("catalog", 0, 1), Stage("ruff", 1, 2), Stage("image", 1, 9)], "abc", 2)
    assert (data["head"], data["dirty"], data["stages"]) == ("abc", 2, 3)
    assert (data["passed"], data["failed"]) == (["catalog"], ["ruff", "image"])
    results = data["results"]
    assert isinstance(results, list)
    assert results == [gate_report.result(Stage("ruff", 1, 2)), gate_report.result(Stage("image", 1, 9))]


def test_a_failed_stage_carries_its_counts_log_rerun_and_findings(logs: Path) -> None:
    write(logs, "ruff", RUFF)
    assert gate_report.result(Stage("ruff", 1, 2)) == {
        "stage": "ruff",
        "exit": 1,
        "seconds": 2,
        "found": 1,
        "problem": "errors",
        "checked": None,
        "unit": "",
        "log": ".quality-reports/ruff.log",
        "rerun": "bash scripts/quality.sh ruff",
        "findings": [
            gate_report.finding("a.py:3:1: F401 [*] `os` imported but unused"),
            gate_report.finding("Found 1 error."),
        ],
    }


def test_a_red_mutation_stage_reports_the_mutant_that_lived_not_the_failure_of_a_caught_one(logs: Path) -> None:
    lives = "src/money.ts:4:7 Arithmetic Survived, replaced by { }"
    counted = "stryker.config.json: on the changed lines 8 Killed, 1 Survived, 2 Timeout"
    verdict = "mutation on changed lines: 1 failed (survived, run by no test, or no report)"
    caught = "AssertionError: expected 41 to be 42\n      Tests  3 failed | 2 passed (5)"
    write(logs, "web:mutation-changed", f"{caught}\n{lives}\n{counted}\n{verdict}")
    found = gate_report.result(Stage("web:mutation-changed", 1, 2))
    assert [found[name] for name in ("found", "problem", "checked", "unit")] == [1, "not caught", 11, "mutants"]
    assert found["findings"] == [gate_report.finding(lives)]


def test_a_failed_stage_without_counts_or_log_still_says_how_to_run_it(logs: Path) -> None:
    assert gate_report.result(Stage("image", 1, 9)) == {
        "stage": "image",
        "exit": 1,
        "seconds": 9,
        "found": None,
        "problem": None,
        "checked": None,
        "unit": None,
        "log": ".quality-reports/image.log",
        "rerun": "bash scripts/quality.sh image",
        "findings": [],
    }


def test_the_closing_lines_say_so_when_the_report_lost_a_stage() -> None:
    assert gate_report.closing([Stage("a", 0, 1)], PLAIN, (2, 1)) == [
        "",
        "1 stages, 0 failed",
        "The report lost stages: 2 ran, 1 failed by their exit codes.",
        "One or more stages FAILED; each ran to the end.",
        "report: .quality-reports/report.json",
    ]


def test_the_closing_lines_name_the_failed_stages() -> None:
    assert gate_report.closing([Stage("a", 0, 1), Stage("b", 1, 1), Stage("c", 2, 1)], PLAIN) == [
        "",
        "3 stages, 2 failed: b, c",
        "One or more stages FAILED; each ran to the end.",
        "report: .quality-reports/report.json",
    ]
    assert gate_report.closing([Stage("a", 0, 1)], PLAIN)[1:3] == ["1 stages, 0 failed", "Every stage is green."]


def test_the_command_runs_a_whole_report(
    logs: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setenv("VIKHA_REPORT", "full")
    monkeypatch.setattr(gate_report, "git", fake_git)
    write(logs, "catalog", "0 dependencies outside the catalogs\n")
    assert gate_report.main(["gate_report.py", "start"]) == 0
    assert gate_report.main(["gate_report.py", "stage", "catalog", "0", "1", ""]) == 0
    assert gate_report.main(["gate_report.py", "finish", "1", "0"]) == 0
    assert capsys.readouterr().out == (
        "  ✔ catalog                     1s  (0 outside the catalogs)\n"
        "\n1 stages, 0 failed\nEvery stage is green.\nreport: .quality-reports/report.json\n"
    )
    saved = parse_json((logs / "report.json").read_text(encoding="utf-8"))
    assert isinstance(saved, dict)
    assert (saved["head"], saved["dirty"], saved["passed"]) == ("abc", 2, ["catalog"])
    assert gate_report.main(["gate_report.py", "stage", "x", "no", "1", ""]) == 2


def test_the_report_counts_the_changes_without_looking_into_another_repository_the_copy_holds(
    logs: Path, tmp_path: Path
) -> None:
    ran = held_inside(new_repo(tmp_path), tmp_path)
    assert gate_report.main(["gate_report.py", "start"]) == 0
    assert gate_report.main(["gate_report.py", "finish", "1", "0"]) == 0
    saved = parse_json((logs / "report.json").read_text(encoding="utf-8"))
    assert isinstance(saved, dict)
    assert (saved["dirty"], ran.exists()) == (3, False)  # .gitmodules, tool.sh and the run's folder
