# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""from_stable.sh takes a copy of the last Stable to this version three times, says what went wrong, and leaves nothing.

It runs whole in a small repository of its own, whose version 1.3.0 follows the release 1.2.0. Docker is
`fake_docker.py`; `curl` answers as the server that was started last; what the copy answers to from_stable.py is a file
of the test, `was.json` from the last Stable and `now.json` from the new version.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

import pytest
from parsing import Json
from repo import ROOT
from shellstubs import calls, install
from upgrade_data import make_release, make_step, write_files

PYTHON = f"""#!/bin/sh
case "$*" in
  *socket*) echo 18080 ;;
  *"from_stable.py fill"*) printf 'fill %s\\n' "$4" >> "$STUB_LOG"; echo '{{}}' ;;
  *"from_stable.py read"*)
    case "$(cat "$STUB_HAS/../serving")" in
      ghcr.io/*) echo 'read the last Stable' >> "$STUB_LOG"; cat "$STUB_HAS/../was.json" ;;
      *) echo 'read the new version' >> "$STUB_LOG"; cat "$STUB_HAS/../now.json" ;;
    esac ;;
  *) exec {sys.executable} "$@" ;;
esac
"""
CURL = """#!/bin/sh
case "$(cat "$STUB_HAS/../serving")" in
  ghcr.io/*) echo '{"version": "1.2.0", "build": "0ld5ab1"}' ;;
  *) cat "$STUB_HAS/../health" 2>/dev/null || printf '{"version": "%s", "build": "%s"}' "$STUB_VERSION" "$STUB_BUILD" ;;
esac
"""
GIT = """#!/bin/sh
case "$1" in tag) printf 'vikha-v1.1.0\\nvikha-v1.2.0\\n' ;; *) echo "$STUB_BUILD" ;; esac
"""
ACME: dict[str, Json] = {"/api/workspaces": {"status": 200, "body": {"workspaces": [{"id": "w1", "name": "Acme"}]}}}


@dataclass(frozen=True)
class Ended:
    """How the check ended: its exit code, and all it said, its own number as N."""

    code: int
    said: str


@dataclass(frozen=True)
class Machine:
    """The machine the check runs on."""

    folder: Path

    def write(self, **files: str) -> None:
        """What the stand-ins read."""
        for name, text in files.items():
            (self.folder / name).write_text(text)

    def check(self) -> Ended:
        """The check run to its end."""
        stubs = {"python3": PYTHON, "curl": CURL, "git": GIT, "sleep": "#!/bin/sh\n"}
        docker = (ROOT / "scripts/checks/tests/fake_docker.py").read_text()
        stood = {"STUB_HAS": str(self.folder / "has"), "STUB_VERSION": "1.3.0", "STUB_BUILD": "abc1234"}
        put = install(self.folder, {**stubs, "docker": f"#!{sys.executable}\n{docker}"})
        env = {**os.environ, **put, **stood, "TMPDIR": str(self.folder / "tmp")}
        script = self.folder / "repo/scripts/checks/from_stable.sh"
        ended = subprocess.run(["bash", str(script)], capture_output=True, text=True, env=env, check=False)
        return Ended(ended.returncode, re.sub(r"from-stable-\d+", "from-stable-N", ended.stdout + ended.stderr))

    def there(self) -> list[str]:
        """What is on the machine now."""
        return sorted(one.name.replace("|", "/") for one in (self.folder / "has").iterdir())


@pytest.fixture(name="machine")
def fixture_machine(tmp_path: Path) -> Machine:
    """A machine with an image of PostgreSQL, a container and a network that are not the check's, on which all is well."""
    repo = tmp_path / "repo"
    shutil.copytree(ROOT / "deploy", repo / "deploy")
    shutil.rmtree(repo / "deploy/upgrades")
    (repo / "scripts/checks").mkdir(parents=True)
    for name in ("*.sh", "checks/*.sh", "checks/*.py"):
        for code in (ROOT / "scripts").glob(name):
            shutil.copy(code, repo / "scripts" / code.relative_to(ROOT / "scripts"))
    write_files(repo / "deploy/upgrades", make_release(), make_release(version="1.3.0"))
    (repo / "version.txt").write_text("1.3.0\n")
    (repo / "scripts/checks/from_stable.json").write_text('{"empty": {"invoices": "come with a file"}}')
    for folder in ("has", "tmp"):
        (tmp_path / folder).mkdir()
    for thing in ("image postgres:17", "container acme-db", "network acme", "volume acme-data"):
        (tmp_path / "has" / thing).touch()
    machine = Machine(tmp_path)
    answers = json.dumps(ACME)
    machine.write(**{"was.json": answers, "now.json": answers, "rows": "invoices 0\ntasks 3\n", "says": ""})
    return machine


THEIRS = ["container acme-db", "image postgres:17", "network acme", "volume acme-data"]


def test_ac1_each_database_is_filled_under_the_last_stable_and_read_under_both(machine: Machine) -> None:
    ended = machine.check()
    assert (ended.code, ended.said.count("every record of 1.2.0 is answered the same")) == (0, 3), ended.said
    steps = [line for line in calls(machine.folder) if re.match(r"fill|read|docker (run|stop)", line)]
    told = [re.sub(r"^docker (\w+) .* (\S+)$", r"\1 \2", re.sub(r"from-stable-\d+", "N", line)) for line in steps]
    one = ["run postgres:17", "run ghcr.io/codestreamly/vikha:1.2.0", "fill {}", "read the last Stable"]
    two = ["docker stop vikha-N", "run vikha:N", "read the new version"]
    assert told == [line.format(name) for name in ("empty", "one", "demo") for line in (*one, *two)]


def test_ac1_both_versions_serve_the_same_database_and_the_same_data(machine: Machine) -> None:
    machine.check()
    runs = [line for line in calls(machine.folder) if line.startswith("docker run") and "--volume" in line]
    old, new = (re.sub(r" \S+$", "", run) for run in runs[:2])
    assert old == new
    assert re.search(r"postgresql://vikha:\w+@vikha-from-stable-\d+-db:5432/postgres", old) is not None


def test_ac1_the_steps_of_a_breaking_release_since_the_last_stable_run_between_the_two(machine: Machine) -> None:
    ended = machine.check()
    step = make_step()
    log = calls(machine.folder)
    ran = [line.partition(" -c ")[2] for line in log if line.partition(" -c ")[2] in step.values()]
    assert ran == [step["applies_if"], step["do"], step["verify"]] * 3
    assert ended.said.count("from-stable: the step 1.3.0/rename-acme\n") == 3


def test_ac1_a_step_that_does_not_apply_is_passed_over(machine: Machine) -> None:
    step = make_step()
    machine.write(says=f"{step['applies_if']}\nf\n")
    assert (machine.check().code, [line for line in calls(machine.folder) if str(step["do"]) in line]) == (0, [])


def test_ac1_only_the_step_itself_may_write_to_the_database(machine: Machine) -> None:
    machine.check()
    step = make_step()
    read_only = {
        line.partition(" -c ")[2] for line in calls(machine.folder) if "default_transaction_read_only=on" in line
    }
    assert read_only == {step["applies_if"], step["verify"]}


@pytest.mark.parametrize("part", ["applies_if", "do", "verify"])
def test_ac3_a_step_the_database_cannot_run_fails_the_check_and_is_named(machine: Machine, part: str) -> None:
    machine.write(says=f"{make_step()[part]}\nERROR\n")
    ended = machine.check()
    assert ended.code == 1
    assert ended.said.endswith("ERROR\nfrom-stable: the database could not run the step 1.3.0/rename-acme\n")


def test_ac3_a_step_that_did_not_do_what_it_says_is_named(machine: Machine) -> None:
    machine.write(says=f"{make_step()['verify']}\nf\n")
    ended = machine.check()
    assert ended.code == 1
    assert ended.said.endswith("from-stable: the step 1.3.0/rename-acme did not do what it says\n")


@pytest.mark.parametrize(
    ("log", "why"),
    [
        (
            "Error: The migration 20270101000000_acme did not run: no such column",
            "The migration 20270101000000_acme did not run",
        ),
        ("Error: no key", "No migration failed: see the log above"),
    ],
)
def test_ac3_a_new_version_that_does_not_start_names_the_migration(machine: Machine, log: str, why: str) -> None:
    machine.write(refuses=log)
    ended = machine.check()
    assert ended.code == 1
    assert log in ended.said
    assert ended.said.endswith(f"from-stable: empty: 1.3.0 did not start on the data of 1.2.0. {why}\n")


def test_ac3_a_new_version_that_answers_as_another_build_fails(machine: Machine) -> None:
    machine.write(health='{"version": "1.2.9", "build": "0ther00"}')
    ended = machine.check()
    assert ended.code == 1
    assert "from-stable: /health answered 1.2.9+0ther00, not 1.3.0+abc1234\n" in ended.said


def test_ac3_a_record_that_is_gone_is_named(machine: Machine) -> None:
    gone: Json = {"/api/workspaces": {"status": 200, "body": {"workspaces": []}}}
    machine.write(**{"now.json": json.dumps(gone)})
    ended = machine.check()
    fault = 'from-stable: /api/workspaces workspaces[w1] is gone, it was {"id": "w1", "name": "Acme"}\n'
    assert (ended.code, ended.said.endswith(fault)) == (1, True), ended.said


def test_ac2_a_table_no_record_went_into_fails_the_check(machine: Machine) -> None:
    machine.write(rows="invoices 0\nreceipts 0\ntasks 3\n")
    ended = machine.check()
    assert ended.code == 1
    assert ended.said.endswith("from-stable: no record was put into the table receipts\n")


@pytest.mark.parametrize("stopped", [{}, {"refuses": "no key"}, {"now.json": "{}"}, {"rows": "receipts 0\n"}])
def test_ac4_nothing_of_its_own_is_left_passed_or_not(machine: Machine, stopped: dict[str, str]) -> None:
    machine.write(**stopped)
    machine.check()
    assert (machine.there(), list((machine.folder / "tmp").iterdir())) == (THEIRS, [])


def test_ac4_an_image_it_had_to_download_goes_and_one_that_was_there_stays(machine: Machine) -> None:
    stable = "image ghcr.io/codestreamly/vikha:1.2.0"
    (machine.folder / "has" / stable.replace("/", "|")).touch()
    (machine.folder / "has/image postgres:17").unlink()
    assert machine.check().code == 0
    assert machine.there() == ["container acme-db", stable, "network acme", "volume acme-data"]
