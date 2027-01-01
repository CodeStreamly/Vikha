# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The gate runs on one named build of Node, the release .node-version names: the first of the path, else the one nvm
keeps, which every stage and what it starts then run on; where neither is that build, it says which it met."""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

import pytest
from gitrepo import repo_with_our_scripts, write_file
from repo import ROOT

GATE = (ROOT / "scripts/quality.sh").read_text(encoding="utf-8")
GOES = "the stages run\n"
GET_IT = (
    'get it with "nvm install 26.15.0", or from https://nodejs.org/dist/v26.15.0/ and put it first on the path, then '
    "start again.\n"
)
NAMED = 'echo "26.15.0 3.5.10 false $0"'
OTHER = 'echo "26.15.1 3.5.10 false /a place/node"'
NVM = "nvm/versions/node/v26.15.0/bin"


@pytest.fixture(name="gate")
def gate_of_a_repository_that_names_its_node(tmp_path: Path) -> Path:
    """A folder that names the release 26.15.0, with the gate as far as its first stage."""
    write_file(tmp_path, "scripts/quality.sh", GATE[: GATE.index("# name|folder|command")] + 'echo "the stages run"\n')
    write_file(tmp_path, ".node-version", "26.15.0\n")
    (tmp_path / "scripts/checks").mkdir()
    shutil.copy(ROOT / "scripts/checks/turn.sh", tmp_path / "scripts/checks")
    return tmp_path


def started(gate: Path, path: str, *args: str, nvm: str = "nvm") -> subprocess.CompletedProcess[str]:
    """What the gate says and how it ends, started with this path; nvm's folder is the one of this name beside it."""
    kept = {name: value for name, value in os.environ.items() if not name.startswith(("VIKHA_", "HEAVY_TURN"))}
    return subprocess.run(
        ["/bin/bash", "scripts/quality.sh", *args],
        cwd=gate,
        env={**kept, "NVM_DIR": nvm and str(gate / nvm), "PATH": path},
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )


def program(folder: Path, name: str, script: str) -> Path:
    """This script as a program of the folder; the folder it stands in."""
    made = write_file(folder, name, f"#!/bin/sh\n{script}\n")
    made.chmod(0o755)
    return made.parent


def with_node(folder: Path, script: str) -> str:
    """A path whose first `node` is this script."""
    return f"{program(folder, 'bin/node', script)}{os.pathsep}{os.environ['PATH']}"


def test_the_named_build_runs_the_stages(gate: Path) -> None:
    program(gate, f"{NVM}/node", "exit 127")
    ran = started(gate, with_node(gate, NAMED), "ruff")
    assert (ran.returncode, ran.stdout, ran.stderr) == (0, GOES, "")


def test_with_another_node_first_the_run_takes_the_named_one_nvm_keeps_and_says_so_once(gate: Path) -> None:
    kept = program(gate, f"{NVM}/node", NAMED)
    ran = started(gate, with_node(gate, OTHER), "ruff")
    told = f"The first node of the path is 26.15.1 (/a place/node): this run takes Node 26.15.0 from {kept}.\n"
    assert (ran.returncode, ran.stdout, ran.stderr) == (0, told + GOES, "")


def test_nvm_s_own_folder_is_the_home_folder_s_where_it_names_none(gate: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    kept = program(gate, NVM.replace("nvm", ".nvm", 1) + "/node", NAMED)
    monkeypatch.setenv("HOME", str(gate))
    ran = started(gate, with_node(gate, "exit 127"), "ruff", nvm="")
    told = f"No node of the path answers: this run takes Node 26.15.0 from {kept}.\n"
    assert (ran.returncode, ran.stdout, ran.stderr) == (0, told + GOES, "")


@pytest.mark.parametrize("kept", [OTHER, 'echo "26.15.0 4.1.1 true $0"'], ids=["another release", "another OpenSSL"])
def test_a_build_nvm_keeps_that_is_not_the_named_one_is_not_taken(gate: Path, kept: str) -> None:
    program(gate, f"{NVM}/node", kept)
    ran = started(gate, with_node(gate, OTHER), "ruff")
    assert (ran.returncode, ran.stdout, "get it with" in ran.stderr) == (2, "", True)


@pytest.mark.parametrize(
    ("node", "told"),
    [
        (OTHER, "The first node of the path is 26.15.1 (/a place/node)"),
        (
            'echo "26.15.0 4.1.1 true /brew/node"',
            "The first node of the path is 26.15.0 built on this machine's own OpenSSL 4.1.1 (/brew/node)",
        ),
        ("exit 127", "No node of the path answers"),
    ],
    ids=["another release", "the same release on another OpenSSL", "none"],
)
def test_another_node_starts_no_stage_and_is_told_from_the_wanted_one_in_a_sentence(
    gate: Path, node: str, told: str
) -> None:
    ran = started(gate, with_node(gate, node), "ruff")
    wants = f"{told}, but the gate runs on the official build of Node 26.15.0 (.node-version) alone: {GET_IT}"
    assert (ran.returncode, ran.stdout, ran.stderr) == (2, "", wants)


@pytest.mark.parametrize("args", [["--list"], ["--full", "--list"]])
def test_the_list_of_the_stages_needs_no_node(gate: Path, args: list[str]) -> None:
    ran = started(gate, with_node(gate, "exit 127"), *args)
    assert (ran.returncode, ran.stdout, ran.stderr) == (0, GOES, "")


def test_a_real_node_tells_its_own_release_and_place(gate: Path) -> None:
    node = shutil.which("node")
    assert node is not None
    release = subprocess.run([node, "--version"], capture_output=True, text=True, check=True).stdout.strip()
    write_file(gate, ".node-version", "0.0.0\n")
    ran = started(gate, os.environ["PATH"], "ruff")
    found = ran.stderr.partition("The first node of the path is ")[2]
    assert (ran.returncode, f"v{found.split()[0]}", f"({Path(node).resolve()}), but" in found) == (2, release, True)


def test_a_stage_in_the_sandbox_and_what_it_starts_run_on_the_node_taken(tmp_path: Path) -> None:
    made = repo_with_our_scripts(tmp_path / "app")
    write_file(made, ".node-version", "26.15.0\n")
    kept = program(made, f"{NVM}/node", NAMED)
    path = with_node(made, OTHER)
    program(made, "bin/sandbox-exec", 'shift 2; exec "$@"')
    program(made, "bin/uv", f"sh -c node > '{made}/seen'")
    ran = started(made, path, "unicode")
    assert (ran.returncode, (made / "seen").read_text()) == (0, f"26.15.0 3.5.10 false {kept}/node\n"), ran.stderr
