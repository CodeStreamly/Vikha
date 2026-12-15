"""The shell guard's rows for the defects queued in VK-63: each false refusal passes, each hole is refused.

Points: 11 and 12 (a variable that points a program's config into the repository, writes into git's own settings),
14 (a process substitution's commands, an array's values), 15 (a plain copy into a folder writes the source's name
there), 23 (`CLAUDE_PROJECT_DIR=<top>` before a hook run), 24 (`$HOME` read when nothing on the line moves it).
"""

from __future__ import annotations

import pytest
import shell_guard as guard
from hookcalls import call
from repo import ROOT

BODY = '<<\'EOF\'\n    ("echo x > scripts/quality.sh", "writes"),\nEOF'
SCRATCH = "/work/scratch"  # a folder outside the repository; never created, only named

PASSES = [
    # 23: the top in CLAUDE_PROJECT_DIR is where the hook runs anyway
    f"CLAUDE_PROJECT_DIR={ROOT} python3 /opt/core/hooks/deny.py < /tmp/scratch/x.json",
    # 14: a read inside a process substitution, and quoted text that looks like one
    "diff <(git show HEAD:scripts/checks/repo.py) scripts/checks/repo.py",
    "cat <(echo hi)",
    "grep -n '<(' scripts/checks/shell_quotes.py",
    "files=(scripts/checks/repo.py); echo ${#files[@]}",
    # 24: an append outside the repository
    f"cat >> $HOME/.claude/notes.md {BODY}",
    f"cat >> ${{HOME}}/notes/rows.md {BODY}",
    f"cat >> /tmp/other/tests/test_x.py {BODY}",
    # 15: a plain copy of a file into a folder
    f"cd {SCRATCH} && cp /etc/hosts .",
    f"cd {SCRATCH} && cp scripts/checks/repo.py .",
    "cp /tmp/notes.txt scripts/checks/",
    "cp /tmp/a.md /tmp/b.md docs/",
    # 11, 12: a config outside the repository, and reads
    "HOME=/tmp/vk63-home git --version",
    "GIT_CONFIG_GLOBAL=/dev/null git status",
    "rg -n LESSOPEN scripts/checks",
    "cat .git/config",
]
REFUSED = [
    # 23: code fed from stdin still counts every path it names; the prefix is dropped only for the top
    "X=1 python3 - <<EOF\nopen('scripts/checks/repo.py', 'w')\nEOF",
    "python3 - scripts/checks/repo.py < /tmp/w.py",
    "python3 -X dev - scripts/checks/repo.py < /tmp/w.py",
    f"CLAUDE_PROJECT_DIR={ROOT} python3 - <<EOF\nopen('scripts/checks/repo.py', 'w')\nEOF",
    f"declare -n CLAUDE_PROJECT_DIR=HOME; CLAUDE_PROJECT_DIR={ROOT} git status",
    f"CLAUDE_PROJECT_DIR={ROOT} HOME={ROOT} git status",
    f"CLAUDE_PROJECT_DIR={ROOT}/.claude python3 /opt/core/hooks/deny.py < /tmp/x.json",
    # 14: a write inside a process substitution, an array's values
    "cat <(git checkout -- scripts/checks/repo.py)",
    "cat x >(tee scripts/checks/repo.py)",
    "cat <(rm scripts/checks/repo.py)",
    "cat <(cp /tmp/x scripts/checks/repo.py)",
    "diff a <(echo x > scripts/quality.sh)",
    "zsh -c 'cat =(cp /tmp/x scripts/checks/repo.py)'",
    "f=(/tmp/a scripts/checks/repo.py); rm $f",
    # 24: a HOME the line may move, and real writes of the owner's files
    f"HOME=.; cat >> $HOME/scripts/quality.sh {BODY}",
    f"export HOME=$PWD; cat >> $HOME/x.md {BODY}",
    f"declare -n h=HOME; h=.; cat >> $HOME/x.md {BODY}",
    f"for HOME in .; do cat >> $HOME/x.md {BODY}; done",
    "echo '{}' > .claude/approved-weakenings.json",
    "cp /tmp/x .claude/settings.json",
    "python3 -c \"open('.claude/settings.json', 'w').write('{}')\"",
    "python3 - <<'EOF'\nopen('.claude/approved-weakenings.json', 'w').write('{}')\nEOF",
    # 15: a copy that may write a protected file
    "cp /tmp/repo.py scripts/checks/",
    "cp /tmp/repo.py scripts/checks",
    "cp -r /tmp/copy/scripts .",
    "cp -pR /tmp/copy/scripts .",
    "cp -a /tmp/copy/.githooks .",
    "gcp -t scripts/checks /tmp/repo.py",
    "gcp --target-directory=scripts/checks /tmp/repo.py",
    "cp /tmp/x scripts/quality.sh",
    "cp /tmp/settings.json .claude/",
    "rsync /tmp/x/ .",
    "cp /tmp/x/{a,guarded.py} scripts/checks/",  # guard review: a brace may name a protected file
    "cp /tmp/x/{guarded.py,a} scripts/checks/",
    f"cd /tmp/p && cp --parents scripts/checks/guarded.py {ROOT}/",  # --parents keeps the source's folders
    "cp --parents x/scripts/checks/guarded.py ./",
    # guard review, round 2: an abbreviated or unknown option, a backup suffix: every argument counts
    f"cd /tmp/p && cp --pa scripts/checks/guarded.py {ROOT}/",
    f"cd /tmp/p && cp --paren scripts/checks/guarded.py {ROOT}/",
    f"cd /tmp/p && gcp --parent scripts/checks/guarded.py {ROOT}/",
    "cp --pa x/.claude/settings.json ./",
    "cp --suffix=.py -b /tmp/x/guarded scripts/checks/",
    "SIMPLE_BACKUP_SUFFIX=.py cp -b /tmp/x/guarded scripts/checks/",
    "cp --suffix=.json -b /tmp/x/settings .claude/",
    "cp --backup=numbered /tmp/x/guarded scripts/checks/",
    # guard review, round 2: a brace or a glob may spell a rename
    f"{{typese,-n}}t CLAUDE_PROJECT_DIR=HOME; CLAUDE_PROJECT_DIR={ROOT} git status",
    f"cd /tmp/w && decla* -n CLAUDE_PROJECT_DIR=HOME; CLAUDE_PROJECT_DIR={ROOT} git status",
    # guard review: a rename hidden by quotes or an ANSI-C word keeps the project dir assignment
    f"de''clare -n CLAUDE_PROJECT_DIR=HOME; CLAUDE_PROJECT_DIR={ROOT} git status",
    f"$'\\x64eclare' -n CLAUDE_PROJECT_DIR=HOME; CLAUDE_PROJECT_DIR={ROOT} git status",
    f'"declare" -n CLAUDE_PROJECT_DIR=HOME; CLAUDE_PROJECT_DIR={ROOT} git status',
    # 11, 12: a config pointed into the repository, writes into git's own settings
    "HOME=$PWD git status",
    "HOME=$(pwd) git status",
    "export HOME=$PWD; git status",
    "select HOME in .; do git status; done",
    "set -- .; for HOME; do git status; done",
    "GIT_CONFIG_GLOBAL=.gitconfig git status",
    "GIT_CONFIG_GLOBAL=./x git status",
    "GIT_CONFIG_SYSTEM=.gitconfig git status",
    "GIT_CONFIG=.gitconfig git status",
    "GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.fsmonitor GIT_CONFIG_VALUE_0=x git status",
    "BAT_CONFIG_PATH=./x bat README.md",
    "RIPGREP_CONFIG_PATH=./x rg foo",
    "LESSOPEN='|sh x' less README.md",
    "echo x > .git/worktrees/a/HEAD",
    "cp x .git/config",
    "echo '[core]' >> .git/config",
]


def test_an_array_of_protected_paths_handed_to_a_writer_is_still_refused() -> None:  # point 25
    assert guard.decide(call("Bash", command='f=(scripts/checks/repo.py); rm "${f[@]}"')) is not None


@pytest.mark.parametrize("command", PASSES)
def test_a_queued_false_refusal_now_passes(command: str) -> None:
    assert guard.decide(call("Bash", command=command)) is None


@pytest.mark.parametrize("command", REFUSED)
def test_a_queued_hole_is_refused(command: str) -> None:
    assert guard.decide(call("Bash", command=command)) is not None
