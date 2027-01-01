# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The whole chain of a long run that lets others go (VH-920): scripts/quality.sh itself, its turn, the queue's program
and the mutation check, in a small repository of the test's own; only Stryker and the programs around it stand in."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

from gitrepo import repo_with_our_scripts, run_git, write_file
from turn_queue import Queue, until

ROOT = Path(__file__).resolve().parents[3]
SERVER = "apps/gantt/server"
LINE = "import '../src/money.ts';\n"
# Stryker as `pnpm exec stryker run <config> ...`: it logs its piece, waits to be let on, and answers by the stand-in.
STRYKER = f"""import os, sys, time
from pathlib import Path
sys.path[:0] = [{str(ROOT / "scripts/checks/tests")!r}, {str(ROOT / "scripts/checks")!r}]
from stryker_stand_in import Made, Stryker, flags
args, log = sys.argv[4:], Path(os.environ["LOG"])
piece = Path(flags(args)["--testFiles"]).name.split(".")[0]
with log.open("a") as said:
    said.write(f"piece {{piece}}\\n")
while not log.with_name(f"go-{{piece}}").exists():
    time.sleep(0.02)
far = "test/zfar.test.ts"
made = Stryker(Path.cwd(), Made("src/money.ts", 2, far, far), Made("src/money.ts", 3))(args)
print(f"INFO Instrumenter Instrumented 1 source file(s) with {{made.made}} mutant(s)")
sys.exit(made.code)
"""
PROGRAMS = {
    "uv": 'shift 2; exec "${PYTHON}" "$@"',
    "sandbox-exec": 'shift 2; exec "$@"',
    "supabase": "exit 1",
    "node": 'echo "26.15.0 3.5.10 false $0"',
    "pnpm": 'exec "${PYTHON}" "${0%/*}/stryker.py" "$@"',
}


def make_repository(tmp_path: Path) -> Path:
    """A repository with this gate, whose change edits two lines of one file; each piece tries one of its tests."""
    made = repo_with_our_scripts(tmp_path / "app")
    for file in ("apps/gantt/web/lint/mutation.json", f"{SERVER}/stryker.config.json"):
        write_file(made, file, (ROOT / file).read_text())
    pieces = made / "scripts/checks/mutation_pieces.py"
    sizes = pieces.read_text().replace("ROUND = 60", "ROUND = 0").replace("TESTS = 500, 100", "TESTS = 500, 1")
    assert sizes.count("ROUND = 0") + sizes.count("TESTS = 500, 1\n") == 2
    pieces.write_text(sizes)
    write_file(made, ".gitignore", ".venv\n.quality-reports\nreports\n__pycache__\n")
    write_file(made, ".node-version", "26.15.0\n")
    write_file(made, f"{SERVER}/src/money.ts", "export const a = 1;\n")
    for test in ("own", "zfar"):
        write_file(made, f"{SERVER}/test/{test}.test.ts", LINE)
    run_git(made, "add", "--all")
    run_git(made, "commit", "-q", "-m", "base")
    run_git(made, "update-ref", "refs/remotes/origin/main", "HEAD")
    write_file(made, f"{SERVER}/src/money.ts", "export const a = 1;\nb\nc\n")
    write_file(made, f"{SERVER}/test/own.test.ts", f"{LINE}// one more\n")
    return made


def start(tmp_path: Path, queue: Queue) -> subprocess.Popen[str]:
    """The gate with the one stage that goes by pieces, in this queue."""
    made = make_repository(tmp_path)
    write_file(tmp_path, "bin/stryker.py", STRYKER)
    for name, script in PROGRAMS.items():
        write_file(tmp_path, f"bin/{name}", f"#!/bin/bash\n{script}\n").chmod(0o755)
    kept = {name: value for name, value in queue.env.items() if not name.startswith("VIKHA_")}
    env = {
        "PATH": f"{tmp_path / 'bin'}{os.pathsep}{kept.pop('PATH')}",
        "PYTHON": str(ROOT / ".venv/bin/python"),
        "VIKHA_TURN": str(queue.file),
        "VIKHA_REPORT": "full",
        "LOG": str(queue.log),
    }
    run = subprocess.Popen(
        ["/bin/bash", "scripts/quality.sh", "server:mutation-changed"],
        cwd=made,
        env={**kept, **env},
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        start_new_session=True,
    )
    queue.runs.append(run)
    return run


def test_ac3_short_runs_go_between_the_pieces_in_their_order_and_the_long_one_ends_with_its_verdict(
    tmp_path: Path, queue: Queue
) -> None:
    long = start(tmp_path, queue)
    until(lambda: queue.said() == ["piece own"])
    queue.join("one")
    queue.join("two")
    standing = [line.split(": ")[1].split(", ")[0] for line in queue.listed().splitlines()]
    for piece in ("own", "zfar"):
        (tmp_path / f"go-{piece}").touch()
    told = long.communicate(timeout=60)[0]
    assert (standing, queue.said()) == (
        ["server:mutation-changed", "one", "two"],
        ["piece own", "one in", "one out", "two in", "two out", "piece zfar"],
    )
    assert (long.returncode, told.count("src/money.ts:3:7 Arithmetic NoCoverage")) == (1, 1), told
