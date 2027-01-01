# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What decides in the step from the last Stable (from_stable.py): which release it is, what was put in and read, what may
differ because a breaking release says so, and which table no record went into."""

from __future__ import annotations

import io
import json
from dataclasses import dataclass
from pathlib import Path

import from_stable
import pytest
import stable_records
from fake_stable import FakeDoor, FakeStable, write_records
from from_stable import last_stable
from parsing import Json, parse_json
from repo import ROOT
from upgrade_data import make_release, make_step

HERE = "http://127.0.0.1:18080"
PLAN = "Acme: /api/plan"
KEY = "{}: /api/workspaces/{{workspace}}/agent-key"


type Said = tuple[int, str, str]


@dataclass(frozen=True)
class Check:
    """from_stable.py as the shell runs it, in a folder of its own."""

    folder: Path
    printed: pytest.CaptureFixture[str]

    def file(self, name: str, value: Json) -> str:
        """The JSON in a file of this name; its path."""
        path = self.folder / name
        path.write_text(json.dumps(value))
        return str(path)

    def say(self, *argv: str) -> Said:
        """The exit code of this command, and what it printed and complained of."""
        code = from_stable.main(list(argv))
        ended = self.printed.readouterr()
        return code, ended.out, ended.err


@pytest.fixture(name="check")
def fixture_check(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> Check:
    """The check over the invented records in place of its own, whose copy of Vikha at HERE is in memory."""
    monkeypatch.setattr(stable_records, "RECORDS", write_records(tmp_path))
    copy = FakeStable()

    def door(_address: str, headers: dict[str, str]) -> FakeDoor:
        return FakeDoor(copy, headers)

    monkeypatch.setattr(from_stable, "HttpDoor", door)
    return Check(tmp_path, capsys)


def plan_of(title: str) -> Json:
    """The answers of a copy whose one task has this title."""
    return {PLAN: {"status": 200, "body": {"plan": {"today": title, "items": [{"key": "HARB-1", "title": title}]}}}}


@pytest.mark.parametrize(
    ("tags", "newest"),
    [
        ("vikha-v0.9.0 vikha-v0.26.0 vikha-v0.10.1", "0.26.0"),
        ("v9.0.0 9.0.0 vikha-v1.0.0-rc.1 vikha-v0.9.0 design-v8.0.0", "0.9.0"),
    ],
)
def test_ac1_the_last_stable_is_the_newest_release_tag(tags: str, newest: str) -> None:
    assert last_stable(tags.replace(" ", "\n")) == newest


@pytest.mark.parametrize("tags", ["", "v9.0.0\n", "vikha-vnext\n"])
def test_ac1_a_repository_without_its_release_tags_is_said(
    tags: str, check: Check, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("sys.stdin", io.StringIO(tags))
    why = "from-stable: no tag vikha-v<version> here: the repository was fetched without its tags\n"
    assert check.say("last") == (1, "", why)


def test_ac2_what_was_put_in_is_read_by_the_browser_that_put_it_in(check: Check) -> None:
    filled, kept, _ = check.say("fill", HERE, "one", "1.4.0")
    (check.folder / "kept.json").write_text(kept)
    code, printed, _ = check.say("read", HERE, str(check.folder / "kept.json"))
    read = parse_json(printed)
    assert isinstance(read, dict)
    asked = [
        "/api/session",
        "/api/workspaces",
        "Lumen Works: /api/plan",
        KEY.format("Lumen Works"),
        PLAN,
        KEY.format("Acme"),
    ]
    assert (filled, code, list(read)) == (0, 0, [*asked, "an AI client let in"])


def test_ac2_a_copy_that_does_not_show_what_was_put_in_fails_before_anything_is_compared(check: Check) -> None:
    lost: Json = [{"call": "POST /api/who", "body": {"name": "Nadia"}, "shows": "Design tool"}]
    write_records(check.folder, databases={"one": lost})
    why = "from-stable: 1.5.0 does not show what was put in: Design tool\n"
    assert check.say("fill", HERE, "one", "1.5.0") == (1, "", why)


def test_ac3_every_fault_is_a_line(check: Check) -> None:
    answers = check.file("was", plan_of("Pay by card")), check.file("now", plan_of("Pay"))
    fault = f'from-stable: {PLAN} plan.items[HARB-1].title was "Pay by card" and is now "Pay"\n'
    assert check.say("compare", *answers, "1.1.0", check.file("manifest", {"releases": []})) == (1, "", fault)


@pytest.mark.parametrize(("last", "code"), [("1.1.0", 0), ("1.2.0", 1)])
def test_ac3_what_a_breaking_release_changes_may_differ_until_it_is_the_last_stable(
    last: str, code: int, check: Check
) -> None:
    answers = check.file("was", plan_of("Pay by card")), check.file("now", plan_of("Pay"))
    manifest = check.file("manifest", {"releases": [make_release(answers=["/api/plan plan.items.title"])]})
    assert check.say("compare", *answers, last, manifest)[0] == code


def test_the_sql_steps_since_the_last_stable_are_given_in_order_and_a_shell_one_is_said(check: Check) -> None:
    sql = make_step()
    newer = make_release(version="1.10.0", steps=[make_step(id="move", runs="shell"), make_step(id="again")])
    manifest = check.file("manifest", {"releases": [newer, make_release(), make_release(version="1.1.0")]})
    fields = [sql["applies_if"], sql["do"], sql["verify"]]
    asked = "".join(f"{one}\0" for name in ("1.2.0/rename-acme", "1.10.0/again") for one in (name, *fields))
    passed = "from-stable: the step 1.10.0/move runs in a copy's folder, so it is not tried here\n"
    assert check.say("steps", "1.1.0", manifest) == (0, asked, passed)


def test_ac2_a_table_no_record_went_into_is_named_unless_its_reason_is_given(check: Check) -> None:
    (check.folder / "rows").write_text("costs 0\ninvoices 0\nreceipts 0\ntasks 3\n")
    faults = [f"from-stable: no record was put into the table {name}\n" for name in ("costs", "receipts")]
    assert check.say("tables", str(check.folder / "rows")) == (1, "", "".join(faults))


def test_ac2_the_part_of_a_table_kept_by_days_is_left_out_with_that_table(check: Check) -> None:
    (check.folder / "rows").write_text("invoices 0\ninvoices_20270101 0\nreceipts_20270101 0\n")
    fault = "from-stable: no record was put into the table receipts_20270101\n"
    assert check.say("tables", str(check.folder / "rows")) == (1, "", fault)


@pytest.mark.parametrize(
    ("asked", "why"),
    [
        (f"read {HERE} @/list", "@/list is not a JSON object"),
        ("steps 1.0.0 @/list", "@/list: the manifest is not an object"),
        ("tables @/none", "[Errno 2] No such file or directory: '@/none'"),
    ],
)
def test_a_file_that_does_not_read_is_named(asked: str, why: str, check: Check) -> None:
    check.file("list", [])
    code, _, error = check.say(*asked.replace("@", str(check.folder)).split())
    assert (code, error) == (1, f"from-stable: {why.replace('@', str(check.folder))}\n")


@pytest.mark.parametrize("asked", ["", "tables", f"fill {HERE}"])
def test_a_call_with_no_command_shows_how_it_is_run(asked: str, check: Check) -> None:
    code, _, error = check.say(*asked.split())
    assert (code, "from_stable.py compare <was> <now> <last> <manifest>" in error) == (2, True)


def test_the_check_runs_by_its_name_alone_and_never_in_the_everyday_gate() -> None:
    gate = (ROOT / "scripts/quality.sh").read_text(encoding="utf-8")
    everyday = gate.partition("\nSTAGES=(\n")[2].partition("\n)\n")[0]
    assert ('"image|.|bash scripts/checks/image.sh"' in everyday, "from_stable" in everyday) == (True, False)
    by_name = gate.partition("\nNAMED=(")[2].partition(")\n")[0]
    assert '"from-stable|.|bash scripts/checks/from_stable.sh"' in by_name
    assert '\nif [[ ${#selected[@]} -gt 0 ]]; then STAGES+=("${NAMED[@]}"); fi\n' in gate
    on_github = (ROOT / ".github/workflows/quality.yml").read_text(encoding="utf-8")
    assert "from-stable" in on_github.partition("grep -vxE '")[2].partition("'")[0].split("|")


def test_a_release_waits_for_the_check_on_github_with_every_tag_at_hand_and_no_right_to_write() -> None:
    workflow = (ROOT / ".github/workflows/footprint.yml").read_text(encoding="utf-8")
    job = workflow.partition("\n  from-stable:\n")[2].partition("\n  record:\n")[0]
    held = ["        run: bash scripts/checks/from_stable.sh", "      contents: read"]
    assert [line for line in job.splitlines() if "run:" in line or "contents:" in line] == held[::-1]
    assert ("fetch-depth: 0 " in job, "continue-on-error" in job, "    if:" in job) == (True, False, False)
