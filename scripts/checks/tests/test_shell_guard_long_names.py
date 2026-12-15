"""The shell guard never crashes on a word the file system cannot take as a path (too long, a NUL byte in it).

Main's copy crashed on `tail -c 400000 <file> | python3 -c "<multi-line script>"`: the script text was taken as a path
and `Path.is_dir` raised `OSError [Errno 63] File name too long`. Where the disk's answer decides a write or a
delete, no answer counts as the worse one; an error the hook did not foresee refuses the command.
"""

from __future__ import annotations

from pathlib import Path

import guarded
import pytest
import shell_guard as guard
import shell_targets
from hookcalls import call

LONG = "x" * 2000
SCRIPT = "import sys\n" + "\n".join(f"v{i} = sys.stdin.read({i})  # {LONG[:60]}" for i in range(40))
UNREADABLE = Path("/tmp") / LONG  # noqa: S108 - a name no file system takes, never created

PASSES = [
    f'tail -c 400000 /tmp/notes.txt | python3 -c "{SCRIPT}"',
    f"echo x > /tmp/{LONG}",
    f"cat /tmp/{LONG}",
    "cat /tmp/a\x00b",
    f"python3 -c \"x = 'a/{LONG}.py'\"",
    f"cat a/{LONG}.txt",
    f"cd a/{LONG} && ls",
    "cd /tmp/a\x00b && ls",
    f"cat /tmp/{LONG}*",
    f"cat a/{LONG}*",
    f"git -C a/{LONG} status",
    f"cat ~/{LONG}",
    f"echo x > scripts/checks/{LONG}",  # no guard by that name, and the disk takes none
    f"rm a/{LONG}",  # inside the repository git says what is there: nothing by that name
]
ASKED = [f"rm /tmp/{LONG}", f"mv /tmp/{LONG} /tmp/b"]  # outside, the disk cannot say whether it is there
REFUSED = [
    "rm /tmp/a\x00b",
    "echo x > /tmp/a\x00b; cat scripts/quality.sh",
    f"cat /tmp/{LONG} > scripts/quality.sh",
    f"echo x > scripts/quality.sh; cat /tmp/{LONG}",
    f"cp /tmp/{LONG} scripts/quality.sh",
]
# folders of short names past the longest path the system reads: a link among them (`L -> scripts/checks`) is not
# followed by `resolve()`, so where they lead is unknown
DEEP = "/".join(["c" * 200] * 6)
PAST_THE_LIMIT = [
    f"cd /tmp && cd {DEEP} && echo x > L/shell_guard.py",
    f"cd /tmp && {' && '.join(['cd ' + 'c' * 200] * 6)} && echo x > L/shell_guard.py",
    f"echo x > /tmp/{'/'.join(['c' * 200] * 5)}/{'L' * 20}",  # only the last part goes past the limit
]


def answer(command: str) -> str | None:
    """The guard's answer for a Bash call with this command."""
    return guard.decide(call("Bash", command=command))


@pytest.mark.parametrize("command", PASSES)
def test_an_unreadable_name_that_writes_nothing_protected_passes_without_a_crash(command: str) -> None:
    assert answer(command) is None


@pytest.mark.parametrize("command", ASKED)
def test_a_delete_outside_the_repository_the_disk_cannot_check_is_put_to_the_owner(command: str) -> None:
    assert '"permissionDecision": "ask"' in (answer(command) or "")


@pytest.mark.parametrize("command", REFUSED)
def test_a_nul_byte_or_a_protected_write_beside_a_long_name_is_refused(command: str) -> None:
    assert '"permissionDecision": "deny"' in (answer(command) or "")


@pytest.mark.parametrize("command", PAST_THE_LIMIT)
def test_a_write_past_the_longest_path_the_system_reads_is_refused(command: str) -> None:
    assert "so the hook fails closed (OSError" in (answer(command) or "")


def test_a_write_from_a_folder_past_the_limit_is_refused() -> None:
    event = call("Bash", command="echo x > L/shell_guard.py") | {"cwd": f"{UNREADABLE.parent}/{DEEP}"}
    assert "so the hook fails closed (OSError" in (guard.decide(event) or "")


def test_a_folder_the_disk_cannot_read_counts_as_one_that_may_hold_protected_files(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def unread(path: Path) -> guarded.Unread:
        return guarded.Unread(f"File name too long: {path}")

    monkeypatch.setattr(shell_targets, "is_folder", unread)
    assert "it writes `scripts`" in (answer("echo x > scripts") or "")


def test_a_file_system_error_the_hook_did_not_foresee_refuses_the_command(monkeypatch: pytest.MonkeyPatch) -> None:
    def broken(command_line: str, cwd: Path) -> str | None:
        raise OSError(63, "File name too long", command_line + str(cwd))

    monkeypatch.setattr(guard, "reason", broken)
    assert "a path the file system cannot read, so the hook fails closed (OSError" in (answer("ls") or "")


def test_the_disk_questions_say_why_they_have_no_answer() -> None:
    assert [guarded.is_folder(UNREADABLE), guarded.exists(UNREADABLE), guarded.entries(UNREADABLE)] == [
        guarded.Unread(f"[Errno 63] File name too long: '{UNREADABLE}'")
    ] * 3


def test_a_folder_past_the_limit_with_names_that_may_exist_cannot_be_spelled_from_the_disk() -> None:
    with pytest.raises(OSError, match=r"the file system cannot read the folder \(\[Errno 63\] File name too long"):
        guarded.on_disk(Path(f"/private/tmp/{DEEP}/x"))


def test_a_folder_too_long_to_read_keeps_its_written_case() -> None:
    assert str(guarded.on_disk(UNREADABLE / "Quality.SH")) == f"{UNREADABLE}/Quality.SH"
