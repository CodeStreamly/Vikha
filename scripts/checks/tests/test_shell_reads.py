"""The shell guard's readers: a program counts as a reader only while none of its options writes or runs."""

from __future__ import annotations

from pathlib import Path

import pytest
import shell_guard as guard
from hookcalls import call, reason_of
from repo import ROOT

WRITERS = [  # each one passed as a reader before, and writes an owner file
    "sed -n 'w .claude/settings.json' /tmp/x",  # sed's `w` writes
    "sed -n -e 1p -e '1W .claude/settings.json' /tmp/x",
    "sed -n 's/a/b/w .claude/settings.json' /tmp/x",
    "sed -f /tmp/script .claude/settings.json",  # a script the hook cannot read
    "sed -n -e1p -e'w .claude/settings.json' /tmp/x",  # a script glued to -e
    "sed -ne 'w .claude/settings.json' /tmp/x",  # -e inside a cluster of flags
    "sed -n --ex='w .claude/settings.json' /tmp/x",  # sed takes a shortened --expression
    "sed -n --e 'w .claude/settings.json' /tmp/x",
    "sed -n --fi=/tmp/s .claude/settings.json",  # a shortened --file, a script unread
    "git diff --output=.claude/settings.json HEAD .claude/settings.json",
    "git log --output .claude/settings.json -1",
    "git diff --out=.claude/settings.json HEAD",  # git takes a shortened --output
    "git diff -o .claude/settings.json HEAD",
    "git log --outp=.claude/settings.json -1",
    "awk '{print > \".claude/approved-weakenings.json\"}' /tmp/x > /tmp/y",  # awk writes through its own >
    "sort -o .claude/settings.json /tmp/x > /tmp/y",
    "sort -ro .claude/settings.json /tmp/x > /tmp/y",  # o inside a cluster of flags
    "find /tmp -fprint .claude/settings.json 2>/tmp/y",
    "uniq /tmp/x .claude/settings.json",  # uniq's second file is its output
    "uniq -c -f 1 /tmp/x .claude/settings.json",
    "tree -o .claude/settings.json /tmp",
    "tree -ao .claude/settings.json /tmp",
    "echo x | less -o .claude/settings.json",
    "echo x | less -O .claude/settings.json",
    "echo x | less --log-file=.claude/settings.json",
    "file -C -m .claude/settings.json",  # file compiles a magic file next to it
    "F=.claude/settings.json; uniq README.md $F",  # the reviewer's variable form, 13.12
    "F=.claude/settings.json; tree -o $F",
    "F=.claude/settings.json; echo x | less -o $F",
]
GUARD_WRITERS = [  # the same forms on a guard file, not an owner file: refused as a write of it
    ("rg --pre /tmp/run x .", "it writes `.`"),  # rg runs its preprocessor
    ("rg --pre=/tmp/run x .", "it writes `.`"),
    ("F=scripts/quality.sh; uniq README.md $F", "it writes `scripts/quality.sh`"),
    ("F=scripts/quality.sh; tree -o $F", "it writes `scripts/quality.sh`"),
    ("F=scripts/quality.sh; echo x | less -o $F", "it writes `scripts/quality.sh`"),
]
# main's `shell_targets.reader_writes` reads these as writes too (any `--pre*` of rg, every word after uniq's first
# file), which fails closed: they stay refused
MAIN_REFUSES = [
    ("uniq -c -f 1 .claude/settings.json", "only the owner"),
    ("rg --pre-glob '*.gz' x .claude", "it writes `.claude`"),
]
MAYBE_STAYED = [  # a `cd` that may not move the commands after it: they are judged where they started too
    "cd /tmp | true; cat .claude/settings.local.json > .claude/settings.json",
    "cd /tmp & cat /tmp/x > .claude/settings.json",
    "cd /tmp/no-such-folder; cat /tmp/x > .claude/settings.json",
    "cd /tmp/no-such-folder || cat /tmp/x > .claude/settings.json",
    "pushd /tmp/no-such-folder; cat /tmp/x > .claude/settings.json",
    "true || cd /tmp && cat /tmp/x > .claude/settings.json",
    "(cd /tmp); cat /tmp/x > .claude/settings.json",
    "cd /tmp/no-such-folder && true; cat /tmp/x > .claude/settings.json",
    "false && cd /tmp; cat /tmp/x > .claude/settings.json",
    "if false; then cd /tmp; fi; cat /tmp/x > .claude/settings.json",
    "while false; do cd /tmp; done; cat /tmp/x > .claude/settings.json",
    "f() { cd /tmp; }; cat /tmp/x > .claude/settings.json",
    "cd /tmp && cat /tmp/x > .claude/settings.json",  # a folder that exists may still refuse entry
]
READERS = [
    "sed -n 1,5p .claude/settings.json",
    "git log --oneline -1 .claude/settings.json",
    "sort .claude/settings.json",
    "tree -L 2 -I node_modules .claude",
    "file -b .claude/settings.json",
]
COPIES_INTO_OWNER_FILES = [  # a reader's copy may not land in an owner file, the repository or an unread place
    "cat .claude/settings.json > .claude/settings.local.json",  # sed and git forms: WRITERS
    "cat .claude/settings.json > apps/s.json",  # a redirect inside the repository
    'cat .claude/settings.json > "$f"',  # a redirect the hook cannot read
    "cat .claude/settings.json > /tmp/a > /tmp/settings.local.json",  # one more, by its name
    "cat .claude/settings.json > ~/.claude/settings.json",  # the user's own Claude Code settings
    "cat .claude/settings.json > /Users/x/.claude/agents/a.md",  # any .claude folder
    "cat .claude/settings.json > $HOME/.Claude/x.json",
    "python3 -c 'print(1)' .claude/settings.json > /tmp/s.json",
    "python3 - > /tmp/s.json <<'EOF'\nopen('.claude/settings.json')\nEOF",
]
COPIES_OUT = [  # a reader's output outside the repository, in no owner file
    "grep x .claude/approved-weakenings.json 2>/tmp/err",
    "cat .claude/settings.json > /private/tmp/scratchpad/s.json",
    "jq . .claude/settings.json >> /tmp/s.json 2>&1",
    'git add .claude/approved-weakenings.json && GH_TOKEN="$(gh auth token -h github.com)" git push -q origin main',
    "git add scripts/checks/size.py && GITHUB_TOKEN=x git push origin main",  # a token git never reads
]


def decided(command: str) -> str | None:
    """The shell guard's answer to a Bash call of the command."""
    return guard.decide(call("Bash", command=command))


@pytest.mark.parametrize("command", [*WRITERS, *COPIES_INTO_OWNER_FILES])
def test_a_reader_whose_option_writes_is_refused(command: str) -> None:
    assert "only the owner" in reason_of(decided(command))


@pytest.mark.parametrize("command", COPIES_OUT)
def test_a_reader_copying_out_of_the_repository_passes(command: str) -> None:
    assert decided(command) is None


def test_a_reader_redirected_to_a_link_onto_an_owner_file_writes_it(tmp_path: Path) -> None:
    link = tmp_path / "copy.json"
    link.symlink_to(ROOT / ".claude/approved-weakenings.json")
    assert "only the owner" in reason_of(guard.decide(call("Bash", command=f"cat .claude/settings.json > {link}")))


def test_a_variable_naming_a_protected_file_is_a_write() -> None:
    refused = guard.decide(call("Bash", command="OUT=scripts/quality.sh python3 /tmp/x.py"))
    assert "scripts/quality.sh" in reason_of(refused)


@pytest.mark.parametrize(("command", "named"), [*GUARD_WRITERS, *MAIN_REFUSES])
def test_a_reader_whose_option_may_write_a_guard_is_refused(command: str, named: str) -> None:
    assert named in reason_of(decided(command))


@pytest.mark.parametrize("command", MAYBE_STAYED)
def test_a_write_after_a_cd_that_may_not_happen_is_judged_where_it_started(command: str) -> None:
    assert "only the owner" in reason_of(decided(command))


def test_a_write_after_a_cd_to_a_plain_file_in_either_folder_passes() -> None:
    assert guard.decide(call("Bash", command="cd /tmp && cat /tmp/x > notes.txt")) is None


@pytest.mark.parametrize("command", READERS)
def test_a_reader_with_only_reading_options_passes(command: str) -> None:
    assert decided(command) is None
