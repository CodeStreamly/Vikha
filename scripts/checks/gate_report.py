# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The run's report: a line per stage as it ends, the stages of one package grouped, a closing line, and
`.quality-reports/report.json` for agents.

Two readers share one run. A person's terminal gets every stage, green or red. An agent, detected the way std-env
does it (`AI_AGENT`, then each agent's own variable; `VIKHA_REPORT=full` overrides), gets only the failed stages and
the closing line, and reads `report.json`: the stages that passed, and for each failed one its counts, its log, the
command that runs it again and its findings as `path`, `line`, `col`, `rule`, `message`. The same shape as
the shared gate report (agent-kit, thread 2026-12-11-gate-report).

    python scripts/checks/gate_report.py start                                begin a run
    python scripts/checks/gate_report.py stage <name> <exit> <seconds> <next>   a stage ended; <next> follows it
    python scripts/checks/gate_report.py finish                               the closing line and report.json
"""

from __future__ import annotations

import json
import os
import re
import sys
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from commit_gate import git
from parsing import Json, group
from repo import ROOT
from stage_counts import counts
from stage_report import excerpt, lines_of, summary

LOGS = ROOT / ".quality-reports"
RUN = LOGS / "run.tsv"
AGENT_VARIABLES = (
    "AI_AGENT", "CLAUDECODE", "CLAUDE_CODE", "REPL_ID", "GEMINI_CLI", "CODEX_SANDBOX", "CODEX_THREAD_ID", "OPENCODE",
    "AUGMENT_AGENT", "GOOSE_PROVIDER", "JUNIE_DATA", "JUNIE_SHIM_PATH", "COPILOT_AGENT", "COPILOT_CLI", "CURSOR_AGENT",
)  # fmt: skip
FINDING = re.compile(  # `path:line:col message`, tsc's `path(line,col): message`, ruff's ` --> path:line:col`
    r"^(?:-->\s*)?(?P<path>[\w./@+-]+\.\w+)[:(](?P<line>\d+)(?:[:,](?P<col>\d+))?\)?:?\s*(?P<message>.*)$"
)
RULE = re.compile(r"\b(SC\d{4}|TS\d{4,5}|[A-Z]{1,3}\d{3,4})\b|\s{2,}(@?[\w-]+(?:/[\w-]+)*)$")
SHOWN = 5


@dataclass(frozen=True)
class Stage:
    """A stage that ended: its name, its exit code and how long it took."""

    name: str
    code: int
    seconds: int

    @property
    def log(self) -> Path:
        """Where the stage's output is."""
        return LOGS / f"{self.name.replace(':', '-')}.log"

    @property
    def group(self) -> str:
        """The package the stage belongs to (`web` for `web:test`), "" for a stage of its own."""
        return self.name.split(":", 1)[0] if ":" in self.name else ""


def agent_runs(env: dict[str, str]) -> bool:
    """Is an agent reading this terminal, not a person?"""
    return env.get("VIKHA_REPORT") != "full" and any(env.get(name) for name in AGENT_VARIABLES)


@dataclass(frozen=True)
class View:
    """Who reads the terminal: an agent sees only what failed; a terminal gets colors."""

    agent: bool
    colored: bool

    def paint(self, text: str, *, passed: bool) -> str:
        """`text` in green or red on a terminal, plain elsewhere."""
        return f"\x1b[{32 if passed else 31}m{text}\x1b[0m" if self.colored else text

    def mark(self, *, passed: bool) -> str:
        """✔ or ✘, in its color."""
        return self.paint("✔" if passed else "✘", passed=passed)


def stage_lines(stage: Stage, label: str, view: View) -> list[str]:
    """A stage's line, and under a failed one its first findings, its log and how to run it again."""
    said = summary(stage.log)
    passed = stage.code == 0
    failed = "" if passed else view.paint(f"  exit {stage.code}", passed=False)
    line = f"{view.mark(passed=passed)} {label:<24} {stage.seconds:>4}s{failed}" + (f"  ({said})" if said else "")
    if passed:
        return [line]
    log = stage.log.relative_to(ROOT)
    under = [f"    → {found}" for found in excerpt(stage.log, SHOWN)]
    return [line, *under, f"    log: {log} · rerun: bash scripts/quality.sh {stage.name}"]


def block(stages: list[Stage], view: View) -> list[str]:
    """What the terminal shows for stages that ended together: one stage, or a package's group with its count."""
    shown = [stage for stage in stages if not (view.agent and stage.code == 0)]
    if len(stages) <= 1:
        return [f"  {line}" for stage in shown for line in stage_lines(stage, stage.name, view)]
    if not shown:
        return []
    green = sum(stage.code == 0 for stage in stages)
    slowest = stages[0]
    for stage in stages:
        slowest = stage if stage.seconds > slowest.seconds else slowest
    took = sum(stage.seconds for stage in stages)
    tally = f"{green}/{len(stages)} green · slowest {slowest.name} {slowest.seconds}s"
    head = f"  {view.mark(passed=green == len(stages))} {stages[0].group:<24} {took:>4}s  {tally}"
    rows = [
        f"      {line}"
        for number, stage in enumerate(stages, 1)
        if stage in shown
        for line in stage_lines(stage, f"{number}/{len(stages)} {stage.name}", view)
    ]
    return [head, *rows]


def ended(run: list[Stage], following: str) -> list[Stage]:
    """The stages to show now that the last one ended: nothing while its group goes on, else the group or the stage."""
    last = run[-1]
    if last.group and following.split(":", 1)[0] == last.group and ":" in following:
        return []
    together = [last]
    for stage in reversed(run[:-1]):
        if not last.group or stage.group != last.group:
            break
        together.insert(0, stage)
    return together


def read_run(path: Path) -> list[Stage]:
    """The stages of this run so far, in the order they ended."""
    rows = [line.split("\t") for line in path.read_text(encoding="utf-8").splitlines()] if path.is_file() else []
    return [Stage(name, int(code), int(seconds)) for name, code, seconds in rows]


def finding(line: str) -> dict[str, Json]:
    """One finding from a log line: `path:line:col message [RULE]`, or the line alone as its message."""
    match = FINDING.match(line.strip())
    text = group(match, "message") if match else line.strip()
    rule = RULE.search(text)
    return {
        "path": group(match, "path") if match else None,
        "line": int(group(match, "line")) if match else None,
        "col": int(group(match, "col")) if match and group(match, "col") else None,
        "rule": (group(rule, 1) or group(rule, 2)) if rule else None,
        "message": text,
    }


def result(stage: Stage) -> dict[str, Json]:
    """A failed stage as an agent reads it."""
    known = counts("\n".join(lines_of(stage.log)))
    return {
        "stage": stage.name,
        "exit": stage.code,
        "seconds": stage.seconds,
        "found": known.found if known else None,
        "problem": known.problem if known else None,
        "checked": known.checked if known else None,
        "unit": known.unit if known else None,
        "log": str(stage.log.relative_to(ROOT)),
        "rerun": f"bash scripts/quality.sh {stage.name}",
        "findings": [finding(line) for line in excerpt(stage.log, 20)],
    }


def report(run: list[Stage], head: str, dirty: int) -> dict[str, Json]:
    """`report.json`: what an agent needs from the run without opening a log."""
    return {
        "run": datetime.now(UTC).isoformat(timespec="seconds"),
        "head": head,
        "dirty": dirty,
        "stages": len(run),
        "passed": [stage.name for stage in run if stage.code == 0],
        "failed": [stage.name for stage in run if stage.code != 0],
        "results": [result(stage) for stage in run if stage.code != 0],
    }


def closing(run: list[Stage], view: View, ran: tuple[int, int] | None = None) -> list[str]:
    """The last lines: how many stages, which failed, and where the report for agents is. `ran` is what
    `scripts/quality.sh` itself counted (stages, failed); when the report holds fewer, it says so and is not green."""
    failed = [stage.name for stage in run if stage.code != 0]
    count = f"{len(run)} stages, {len(failed)} failed" + (f": {', '.join(failed)}" if failed else "")
    lost = ran is not None and ran != (len(run), len(failed))
    green = not failed and not lost
    verdict = "Every stage is green." if green else "One or more stages FAILED; each ran to the end."
    gap = [f"The report lost stages: {ran[0]} ran, {ran[1]} failed by their exit codes."] if ran and lost else []
    return [
        "",
        view.paint(count, passed=green),
        *[view.paint(line, passed=False) for line in gap],
        view.paint(verdict, passed=green),
        "report: .quality-reports/report.json",
    ]


def record(stage: Stage, following: str, view: View) -> None:
    """Add the stage to the run and show what has ended with it."""
    with RUN.open("a", encoding="utf-8") as run:
        run.write(f"{stage.name}\t{stage.code}\t{stage.seconds}\n")
    shown = block(ended(read_run(RUN), following), view)
    if shown:
        print("\n".join(shown))


def finish(view: View, ran: tuple[int, int]) -> None:
    """Write report.json and show the closing lines."""
    run = read_run(RUN)
    changed = git(ROOT, "status", "--porcelain", "--ignore-submodules=all").splitlines()
    data = report(run, git(ROOT, "rev-parse", "HEAD"), len(changed))
    (LOGS / "report.json").write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print("\n".join(closing(run, view, ran)))


def terminal() -> bool:
    """Does the output go to a terminal (typeshed types `sys.stdout` as possibly `Any`)?"""
    writes: bool = sys.stdout.isatty()
    return writes


def main(argv: list[str]) -> int:
    """Do what the command asks; see the module's text."""
    view = View(agent=agent_runs(dict(os.environ)), colored=terminal())
    match argv[1:]:
        case ["start"]:
            LOGS.mkdir(exist_ok=True)
            RUN.write_text("", encoding="utf-8")
        case ["stage", name, code, seconds, following] if code.isdigit() and seconds.isdigit():
            record(Stage(name, int(code), int(seconds)), following, view)
        case ["finish", stages, failed] if stages.isdigit() and failed.isdigit():
            finish(view, (int(stages), int(failed)))
        case _:
            print(__doc__, file=sys.stderr)
            return 2
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
