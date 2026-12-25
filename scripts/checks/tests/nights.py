# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What the tests of the night branches share: a home folder of the test's own, a main copy whose origin is a bare
repository beside it, one agent worktree, git's own pre-push hook in place, and pieces of work left in them.

A secret or an outside address is put together here from parts, so this file never holds one as it would be sent."""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path

import commit_gate
import night_push
import night_tidy
import pytest
from gitrepo import run_git, write_file
from repo import ROOT
from tasks_board import Runner
from worktrees import NAME, make_copies

DAY = "2026-12-24"
ZERO = "0" * 40
GIT_FOLDER = run_git(ROOT, "--exec-path")
ONE_STAYS = "Night branches: 0 removed, 1 stays."
TOKEN = "ghp_" + "a1B2" * 9
OUTSIDE = "dana" + "@" + "lumen-works.io"
HOOK = """#!/bin/sh
cd '{checks}' && exec '{python}' -c '
import sys
from pathlib import Path
import push_gate
sys.exit(push_gate.main(Path("{root}"), sys.stdin.read()))'
"""

type Files = Mapping[str, str | None]
"""What a commit changes: each file's name and text, None for a file it deletes."""


def own_home(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """A home folder of the test's own, whose global git config names who commits; no GIT_* variable of the caller's
    and no private word list. Git is called from its own folder: `/usr/bin/git` of a Mac is Apple's launcher, which
    takes a third of a second to find git again on every call once HOME is another folder."""
    for name in [name for name in os.environ if name.startswith("GIT_")]:
        monkeypatch.delenv(name)
    monkeypatch.setenv("PATH", GIT_FOLDER, prepend=os.pathsep)
    monkeypatch.setenv("GIT_TERMINAL_PROMPT", "0")
    monkeypatch.delenv("VIKHA_PRIVATE_WORDS", raising=False)
    write_file(tmp_path, "home/.gitconfig", "[user]\n\tname = Dev\n\temail = dev@acme.example\n")
    monkeypatch.setenv("HOME", str(tmp_path / "home"))


def make_machine(tmp_path: Path) -> tuple[Path, Path]:
    """The main copy, pushed to its bare origin, and the agent's worktree `agent-1`; every push passes the real check.

    It is a copy of one built once a test process, since building it is a third of a test's calls of git; the files
    that name its folder name the copy's instead. It gets its own name once it is whole, so a build that stopped midway
    is made again and never copied."""
    built, building = tmp_path.parent / "machine", tmp_path.parent / "machine-unfinished"
    root, place = tmp_path / "main", tmp_path / "main/.claude/worktrees" / NAME
    if not built.exists():
        shutil.rmtree(building, ignore_errors=True)
        first, _ = make_copies(building)
        write_file(first, ".git/info/exclude", ".claude/\n.quality-reports/\n")
        hook = HOOK.format(checks=ROOT / "scripts/checks", python=sys.executable, root=first)
        write_file(first, ".git/hooks/pre-push", hook).chmod(0o755)
        building.rename(built)
    for name in ("main", "origin.git"):
        shutil.copytree(built / name, tmp_path / name)
    git = root / ".git"
    for named in (git / "config", git / "hooks/pre-push", git / "worktrees" / NAME / "gitdir", place / ".git"):
        named.write_text(named.read_text().replace(f"{building}/", f"{tmp_path}/"))
    return root, place


@dataclass
class Machine:
    """The main copy, the agent's worktree and the bare repository standing for GitHub."""

    root: Path
    place: Path
    origin: Path

    def on_github(self) -> dict[str, str]:
        """Every night branch the origin holds, without `night/`, with its commit."""
        shown = run_git(self.origin, "for-each-ref", "--format=%(refname:lstrip=3) %(objectname)", "refs/heads/night")
        return dict(line.split(" ") for line in shown.splitlines())

    def file(self, branch: str, name: str) -> str:
        """A file as today's night branch holds it on the origin."""
        return run_git(self.origin, "show", f"night/{DAY}/{branch}:{name}")

    def night(self, name: str, files: Files) -> str:
        """Today's night branch of that name on the origin, one commit of these files on top of main, which nothing
        here rests on; its hash."""
        return self.nights({name: files})[0]

    def nights(self, branches: Mapping[str, Files], start: str = "origin/main") -> list[str]:
        """Today's night branches of these names, each one commit of its files on top of `start`; their hashes."""
        commits = []
        for files in branches.values():
            run_git(self.root, "checkout", "-q", "--detach", start)
            commits.append(committed(self.root, files))
        run_git(self.root, "checkout", "-q", "main")
        self.publish(dict(zip(branches, commits, strict=True)))
        return commits

    def publish(self, commits: Mapping[str, str]) -> None:
        """The commits as today's night branches of these names, through the pre-push hook as the night push sends
        them, in one push since each is a quarter of a second."""
        branches = [f"{sha}:refs/heads/night/{DAY}/{name}" for name, sha in commits.items()]
        run_git(self.root, "push", "-q", "origin", *branches)


def machine_in(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Machine:
    """A machine of the test's own: its home folder, its copies and its origin."""
    own_home(tmp_path, monkeypatch)
    root, place = make_machine(tmp_path)
    return Machine(root, place, tmp_path / "origin.git")


@dataclass
class Evening(Machine):
    """A machine whose unfinished work is sent in the evening and whose night branches are cleaned up later."""

    capsys: pytest.CaptureFixture[str]

    def send(self) -> None:
        """The evening push of everything unfinished on the machine."""
        assert night_push.send(self.root, DAY) == 0
        self.capsys.readouterr()

    def send_new(self, name: str) -> str:
        """The evening push once the agent's copy has a new file of this name; the commit of the copy's branch."""
        write_file(self.place, name, "1\n")
        self.send()
        return self.on_github()[f"{DAY}/{NAME}"]

    def tidy(self) -> list[str]:
        """The lines of a clean-up that ended well."""
        code, lines = tidied(self, self.capsys)
        assert code == 0
        return lines

    def left(self) -> str:
        """The clean-up's line of the only night branch there is, which it left."""
        counted, line = self.tidy()
        assert counted == ONE_STAYS
        return line


def no_pulls(args: list[str]) -> subprocess.CompletedProcess[str]:
    """`gh` that lists no open pull request."""
    return subprocess.CompletedProcess(args, 0, "[]", "")


def tidied(machine: Machine, capsys: pytest.CaptureFixture[str], gh: Runner = no_pulls) -> tuple[int, list[str]]:
    """The exit code of the night branches' clean-up and the lines it printed."""
    code = night_tidy.tidy(machine.root, gh)
    return code, capsys.readouterr().out.splitlines()


def gone(name: str, commit: str) -> str:
    """The clean-up's line of a branch of today that was removed."""
    branch = f"night/{DAY}/{name}"
    return f"removed {branch} at {commit}; to bring it back: git push origin {commit}:refs/heads/{branch}"


def stays(name: str, why: str) -> str:
    """The clean-up's line of a branch of today that stays."""
    return f"stays   night/{DAY}/{name}: {why}"


def not_taken(files: str) -> str:
    """Why a branch stays for files main neither has as the branch made them nor changed since."""
    return f"main has not taken {files} (not there as the branch made it, not changed there since)"


def only_released(files: str) -> str:
    """Why a branch stays for files main does not have as the branch made them, which only a release changed since."""
    return f"main has not taken {files} (not there as the branch made it, changed there since only by a release)"


def committed(copy: Path, files: Files, message: str = "wip") -> str:
    """A commit of these files (None deletes one) in the copy, on whatever it has checked out; its hash."""
    for name, text in files.items():
        if text is None:
            (copy / name).unlink()
        else:
            write_file(copy, name, text)
    run_git(copy, "add", "--all")
    run_git(copy, "commit", "-q", "--allow-empty", "-m", message)
    return run_git(copy, "rev-parse", "HEAD")


def released(root: Path, files: Files) -> None:
    """These files on the public main, by a push after a green run, as work that is finished gets there."""
    committed(root, files)
    commit_gate.record(root)
    run_git(root, "push", "-q", "origin", "main")


def version_moved(root: Path, files: Files) -> None:
    """A release's own commit on the public main, which changes these files beside the manifest of the versions."""
    released(root, {".release-please-manifest.json": f"{files}\n", **files})


def landed(machine: Machine, *names: str) -> list[str]:
    """Night branches of today of these names, whose one file main has taken a change to since; their commits."""
    commits = machine.nights({name: {"n": name} for name in names})
    released(machine.root, {"n": f"landed after {names[-1]}"})
    return commits


def branch_of(root: Path, name: str, files: Files) -> str:
    """A local branch with one commit of these files on top of origin/main, the copy back on main after; its hash."""
    run_git(root, "checkout", "-q", "-b", name, "origin/main")
    sha = committed(root, files)
    run_git(root, "checkout", "-q", "main")
    return sha


def old_history(root: Path, count: int) -> str:
    """A chain of commits whose first has no parent, as history from before the repository went public; its tip."""
    tree = run_git(root, "rev-parse", "HEAD^{tree}")
    tip = run_git(root, "commit-tree", tree, "-m", "old 1")
    for number in range(2, count + 1):
        tip = run_git(root, "commit-tree", tree, "-p", tip, "-m", f"old {number}")
    return tip
