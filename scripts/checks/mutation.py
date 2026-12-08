"""The mutation score of one Python package against its floor.

Run in the package's folder after `uv run mutmut run`:
`uv run python ../../scripts/checks/mutation.py` (from apps/<app> or packages/<package>).
Score = killed mutants / all mutants (a mutant no test reaches counts as survived). The floor is the measured
score, written in the package's pyproject.toml (`[tool.vikha-mutation] floor`), and only goes up.
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path
from typing import TypedDict

from parsing import parse_toml
from pydantic import TypeAdapter


class Stats(TypedDict):
    killed: int
    total: int


class Floor(TypedDict):
    floor: float


class Tool(TypedDict):
    vikha_mutation: Floor


class Project(TypedDict):
    tool: Tool


STATS = TypeAdapter(Stats)
PROJECT = TypeAdapter(Project)


def main() -> int:
    here = Path.cwd()
    subprocess.run(
        ["uv", "run", "mutmut", "export-cicd-stats"],  # noqa: S607 - uv from PATH
        cwd=here,
        check=True,
        capture_output=True,
    )
    stats = STATS.validate_json((here / "mutants" / "mutmut-cicd-stats.json").read_bytes())
    text = (here / "pyproject.toml").read_text().replace("[tool.vikha-mutation]", "[tool.vikha_mutation]")
    floor = PROJECT.validate_python(parse_toml(text))["tool"]["vikha_mutation"]["floor"]
    score = round(100 * stats["killed"] / stats["total"], 2) if stats["total"] else 0.0
    print(f"{here.name}: mutation score {score}% ({stats['killed']} of {stats['total']} killed), floor {floor}%")
    if score < floor:
        print("Below the floor: tests stopped catching changes they caught before", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
