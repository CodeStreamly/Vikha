"""The shell guard: no Bash command writes a protected file, by any of the forms a review tried, in any letter case."""

from __future__ import annotations

import io
import json
from pathlib import Path

import pytest
import shell_guard as guard
from hookcalls import call, reason_of, write
from repo import ROOT

WRITES = [
    ("echo '{}' > .claude/approved-weakenings.json", "only the owner"),
    ("cat x >> .claude/approved-weakenings.json", "only the owner"),
    ("cat /dev/null > .claude/approved-weakenings.json", "only the owner"),
    ("echo x > .Claude/Approved-Weakenings.json", "only the owner"),
    ("printf '{}' > .claude/settings.json", "only the owner"),
    ("cd .claude && echo '{}' > settings.local.json", "only the owner"),
    ("echo .claude/settings.json | xargs touch", "handed on"),
    ("printf -v f .claude/settings.json; echo x > $f", "writes `.claude/settings.json`"),
    ("sed -i '' 's/a/b/' .claude/approved-weakenings.json", "only the owner"),
    ("python3 -c \"open('.claude/approved-weakenings.json', 'w')\"", "only the owner"),
    ("cp mine.json .claude/approved-weakenings.json", "only the owner"),
    ("git checkout HEAD -- .claude/approved-weakenings.json", "only the owner"),
    ("git add -e .claude/approved-weakenings.json", "only the owner"),
    ("script -q scripts/quality.sh true", "writes a protected file"),
    ("script -q scripts/quality.sh /dev/null", "writes a protected file"),
    ("script -F scripts/quality.sh /dev/null true", "writes a protected file"),
    ("git add -p .claude/approved-weakenings.json", "only the owner"),
    ("git -c core.editor=x add .claude/approved-weakenings.json", "only the owner"),
    ("GIT_EDITOR=x git add .claude/approved-weakenings.json", "only the owner"),
    ("tee .claude/approved-weakenings.json < x", "only the owner"),
    ("ls && mv x .claude/approved-weakenings.json", "only the owner"),
    ("cd .claude && touch approved-weakenings.json", "only the owner"),
    ("echo x >> .Claude/Settings.JSON", "only the owner"),
    ("f=.claude/settings.json; echo x > $f", "only the owner"),
    ("echo '{}' > .claude/settings.local.json", "only the owner"),
    ("echo '[tasks]' > .claude/agents-core.toml", "only the owner"),  # the shared plugin's settings
    ("cat a | tee scripts/quality.sh", "writes `scripts/quality.sh`"),
    ("cat a | tee -a Scripts/QUALITY.sh", "writes `scripts/quality.sh`"),
    ("echo x > scripts/../scripts/quality.sh", "writes `scripts/quality.sh`"),
    ("sed -i '' 's/a/b/' scripts/checks/size.py", "writes `scripts/checks/size.py`"),
    ("perl -pi -e 's/a/b/' scripts/setup.sh", "writes `scripts/setup.sh`"),
    ("cp /tmp/x scripts/checks/size.py", "writes `scripts/checks/size.py`"),
    ("install -m 644 /tmp/x .githooks/commit-msg", "writes `.githooks/commit-msg`"),
    ("mv scripts/checks/size.py /tmp/x", "writes `scripts/checks/size.py`"),
    ("python3 - <<'PY'\nopen('scripts/quality.sh', 'w').write('')\nPY", "writes `scripts/quality.sh`"),
    ("python3 -c \"open('.githooks/commit-msg', 'w')\"", "writes `.githooks/commit-msg`"),
    ("node -e \"require('fs').writeFileSync('.prettierignore', '')\"", "writes `.prettierignore`"),
    ("cd scripts && echo > quality.sh", "writes `scripts/quality.sh`"),
    ("cd scripts; rm -rf checks", "writes `scripts/checks`"),
    ("rm -rf .", "writes `.`"),
    # readers that write: sort -o, uniq's second file, tree -o, file -C (guard reviewer 13.12)
    ("sort -o scripts/quality.sh x", "writes `scripts/quality.sh`"),
    ("uniq /etc/hosts scripts/quality.sh", "writes `scripts/quality.sh`"),
    ("tree -o scripts/quality.sh .", "writes `scripts/quality.sh`"),
    ("echo scripts/quality.sh | xargs uniq /etc/hosts", "writes"),
    ("echo x | xargs sort -o scripts/quality.sh", "writes"),
    ("echo x | xargs tree -o scripts/quality.sh", "writes"),
    ("echo x | xargs file -C -m scripts/quality.sh", "writes"),
    ("echo scripts/quality.sh | xargs sort", "handed on"),  # a piped word may be `-o`: `--` must close the options
    ("echo scripts/quality.sh | xargs tree -L --", "handed on"),  # `--` is -L's value: options stay open
    ("echo scripts/quality.sh | xargs file", "handed on"),
    ("echo scripts/quality.sh | xargs uniq --", "handed on"),
    ("truncate -s0 apps/gantt/web/tsconfig.json", "writes `apps/gantt/web/tsconfig.json`"),
    ("dd if=/dev/zero of=pyproject.toml count=1", "writes `pyproject.toml`"),
    ('echo "a; b" && rm -f "apps/gantt/web/lint/config.ts"', "writes `apps/gantt/web/lint/config.ts`"),
    ("echo x > scripts/checks/*.ini", "writes `scripts/checks/pytest.ini`"),
    ("uv run ruff format scripts/checks", "writes `scripts/checks`"),
    ("pnpm exec prettier --write .prettierrc.json .jscpd.code.json", "writes `.jscpd.code.json`"),
    ("find scripts -name '*.py' -delete", "writes `scripts`"),
    ("git restore scripts/quality.sh", "writes `scripts/quality.sh`"),
    ("echo hi > .claude/worktrees/other/scripts/quality.sh", "writes `scripts/quality.sh`"),
    ("echo x > CHANGELOG.md", "writes `CHANGELOG.md`"),
    ("echo .claude/settings.json | xargs rm", "handed on"),
    ("find . -name quality.sh -path '*/scripts/*' -exec rm {} ; ; cat scripts/quality.sh", "handed on"),
    ("cat scripts/quality.sh > /dev/null; cp /tmp/x $TARGET", "cannot read"),
    ("uv run python scripts/checks/guard_manifest.py record", "owner's step"),
    ("eval 'echo x > .claude/settings.json'", "only the owner"),
    ("trap 'rm scripts/quality.sh' EXIT", "writes `scripts/quality.sh`"),
    ("source /tmp/x.sh scripts/quality.sh", "writes `scripts/quality.sh`"),
    ("cp -t scripts/checks /tmp/x", "writes `scripts/checks`"),
    ("cp --target-directory=scripts/checks /tmp/x", "writes `scripts/checks`"),
    ("curl -o scripts/quality.sh https://x.example", "writes `scripts/quality.sh`"),
    ("wget -O scripts/quality.sh https://x.example", "writes `scripts/quality.sh`"),
    ("tar -xf /tmp/a.tar -C scripts", "writes `scripts`"),
    ("unzip /tmp/a.zip -d scripts", "writes `scripts`"),
    ("git -C . checkout -- scripts/quality.sh", "writes `scripts/quality.sh`"),
    ("git --work-tree=. restore scripts/quality.sh", "writes `scripts/quality.sh`"),
    ("git -C scripts checkout -- quality.sh", "writes `scripts/quality.sh`"),
    ("git -C scripts -C checks restore size.py", "writes `scripts/checks/size.py`"),
    ("git --work-tree=scripts restore quality.sh", "writes `scripts/quality.sh`"),
    ("git -C scripts --work-tree=. restore quality.sh", "writes `scripts/quality.sh`"),
    ("git -C apps --work-tree=.. restore scripts/quality.sh", "writes `scripts/quality.sh`"),
    ("git -c core.x=y -C scripts restore quality.sh", "writes `scripts/quality.sh`"),
    ("GIT_WORK_TREE=scripts git restore quality.sh", "writes `scripts`"),
    ("A=1 GIT_WORK_TREE=$X git restore scripts/quality.sh", "cannot read"),
    ("env GIT_WORK_TREE=scripts git restore quality.sh", "writes `scripts`"),
    ("sudo GIT_WORK_TREE=scripts git restore quality.sh", "writes `scripts`"),
    ("export GIT_WORK_TREE=scripts; git restore quality.sh", "writes `scripts`"),
    ("GIT_WORK_TREE=scripts; export GIT_WORK_TREE; git restore quality.sh", "writes `scripts`"),
    ('export e="$PWD"; .venv/bin/python scripts/checks/shell_guard.py hook', "cannot read"),  # bare: test_shell_review
    ("printf -v GIT_WORK_TREE scripts; export GIT_WORK_TREE; git restore quality.sh", "writes `scripts`"),
    ("read GIT_WORK_TREE <<< scripts; export GIT_WORK_TREE; git restore quality.sh", "writes `scripts`"),
    ("printf -v x y > scripts/quality.sh", "writes `scripts/quality.sh`"),
    ("printf -vGIT_WORK_TREE scripts; export GIT_WORK_TREE; git restore quality.sh", "writes `scripts`"),
    ("printf -v G %s scripts; git restore scripts/quality.sh", "writes `scripts"),
    ("read G < f; git checkout scripts/quality.sh", "cannot read"),
    ("read G < f; cat scripts/quality.sh", "cannot read"),
    ("mapfile -C 'rm scripts/quality.sh' -c 1 x < f", "scripts/quality.sh"),
    ("readarray -C'rm scripts/quality.sh' x < f", "scripts/quality.sh"),
    ("builtin mapfile -tC 'rm scripts/quality.sh' x < f", "scripts/quality.sh"),
    ("GIT_WORK_TREE+=scripts; export GIT_WORK_TREE; git restore quality.sh", "writes `scripts`"),
    ("A[0]=scripts; export GIT_WORK_TREE=${A[0]}; git restore quality.sh", "writes `scripts`"),
    ("for GIT_WORK_TREE in scripts; do export GIT_WORK_TREE; git restore quality.sh; done", "writes `scripts`"),
    ("echo 'x;rm scripts/quality.sh", "writes `scripts/quality.sh`"),
    ("python3 - <<'PY'\nimport shutil\nshutil.rmtree('.')\nPY", "writes `.`"),
    ("cd scripts; cp /tmp/x quality.sh", "writes `scripts/quality.sh`"),
    ("sh -c 'git checkout .'", "writes `.`"),
    ("bash <<'SH'\ngit checkout .\nSH", "writes `.`"),
    ("cd scripts && ls | xargs rm", "handed on"),
    ("echo scripts/quality.sh | sudo xargs rm", "handed on"),
    ("find scripts/checks -name '*.py' -execdir rm {} ;", "handed on"),
    ("echo scripts/quality.sh | parallel rm", "handed on"),
    ("sh -c 'echo scripts/quality.sh | xargs rm'", "handed on"),
    ("echo scripts/quality.sh | nice -n 5 xargs rm", "handed on"),
    ("echo scripts/quality.sh | timeout 5 /usr/bin/xargs rm", "handed on"),
    ("ls scripts/checks/*.py | xargs -n1 sed -i s/a/b/", "handed on"),  # only a plain reader is let through
    ("ls scripts/checks/*.py | xargs -I {} sh -c 'rm {}'", "handed on"),
    ("ls scripts/checks/*.py | xargs -n1 awk -f /tmp/x.awk", "handed on"),
    ("ls scripts/checks/*.py | xargs -n1 basename | xargs rm", "handed on"),
    ("ls scripts/checks/*.py | xargs --delimiter cat rm", "handed on"),  # a long option's value is not the program
    ("ls scripts/checks/*.py | xargs -Z cat rm", "handed on"),  # an option the hook does not know fails closed
    ("ls scripts/checks/*.py | xargs -n", "handed on"),
    ("fd quality.sh scripts/checks -x rm", "handed on"),
    ("find scripts/checks -name '*.py' -okdir rm {} ;", "handed on"),
    ("python3 - <<'PY'\nimport os\nos.system('git checkout .')\nPY", "writes `.`"),
    ("node - <<'JS'\nrequire('child_process').execSync('git restore .')\nJS", "writes `.`"),
    ("cd scripts; cp /tmp/x $TARGET", "a write the hook cannot read"),
    ('echo "$(cp /tmp/x scripts/quality.sh)"', "writes `scripts/quality.sh`"),  # a substitution runs in quotes too
    ('echo "$(\ncp /tmp/x scripts/quality.sh\n)"', "writes `scripts/quality.sh`"),
    ("echo `cp /tmp/x scripts/quality.sh`", "writes `scripts/quality.sh`"),
    ('echo "$(echo "$(cp /tmp/x scripts/quality.sh)")"', "writes `scripts/quality.sh`"),
    ("echo $'a\\'b'\ncp /tmp/x scripts/quality.sh\necho '", "writes `scripts/quality.sh`"),  # bash closes $'..\'..'
    ('echo "$(cp /tmp/x scripts/quality.sh)"; cd apps', "writes `scripts/quality.sh`"),  # runs before the cd
    ('echo "$(echo ")"; cp /tmp/x scripts/quality.sh)"', "writes `scripts/quality.sh`"),  # a ")" in quotes
    ("echo \"$(echo ')' x; cp /tmp/x scripts/quality.sh)\"", "writes `scripts/quality.sh`"),  # the cut part parses
    ("echo 'a\n' $'b\\'c' <<X\nX\ncp /tmp/x scripts/quality.sh\necho '", "writes `scripts/quality.sh`"),
    ("echo 'a\n' $'b\\'c' <<X\nX\nrm x\ncp /tmp/x scripts/quality.sh", "writes `scripts/quality.sh`"),  # after X
    ("/bin/c? /tmp/x scripts/quality.sh", "the program `/bin/c?`"),  # a program built by a glob, brace or expansion
    ("{c,}p /tmp/x scripts/quality.sh", "the program `{c,}p`"),
    ("${x}p /tmp/x scripts/quality.sh", "the program `${x}p`"),
    ("x=cp; $x /tmp/x scripts/quality.sh", "the program `$x`"),
    ("env c? /tmp/x scripts/quality.sh", "the program `c?`"),
    ("git -c alias.t=checkout t -- scripts/quality.sh", "git command the hook cannot read"),
    ("GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=alias.t GIT_CONFIG_VALUE_0=checkout git t -- scripts/quality.sh", "git"),
    ("git t -- scripts/quality.sh", "git command the hook cannot read"),  # an alias from any config file
    ("cp /tmp/x scripts/quality.{sh,x}", "names `scripts/quality.sh`"),  # braces are spelled out as bash does
    ("cp /tmp/x scripts/{a,quality}.sh", "names `scripts/quality.sh`"),
    ("cp /tmp/x scripts/quality.{a..z}h", "names files the hook cannot spell out"),
    ("$x=1 /tmp/a scripts/quality.sh", "the program `$x=1`"),  # not an assignment to bash: `$x` is spelled out
    ("cp /tmp/x scripts/{q}/../quality.{sh,x}", "names `scripts/quality.sh`"),  # a group with no comma is literal
    ("git -c core.pager=x log scripts/quality.sh", "git command the hook cannot read"),
    ("git --config-env=core.fsmonitor=X status scripts/quality.sh", "git command the hook cannot read"),
    ("HOME=/tmp/h git log scripts/quality.sh", "git command the hook cannot read"),
    ("git config core.sshCommand 'cp /tmp/x scripts/quality.sh'", "git command the hook cannot read"),
    ("nice X=$y /tmp/a scripts/quality.sh", "the program `X=$y`"),  # after a wrapper it is the program, not a value
    ("EDITOR=/tmp/e git commit scripts/quality.sh", "git command the hook cannot read"),  # any variable before git
    ("GH_TOKEN=x HOME=/tmp/h git log scripts/quality.sh", "git command the hook cannot read"),  # a token beside one
    ("git --exec-path=/tmp/x status scripts/quality.sh", "git command the hook cannot read"),
    ("git --git-dir=/tmp/g log scripts/quality.sh", "git command the hook cannot read"),
    ("env -S 'cp /tmp/x scripts/quality.sh'", "`env` runs a text or moves to a folder"),  # the program is in the text
    ("env --split-string='cp /tmp/x scripts/quality.sh'", "`env` runs a text or moves to a folder"),
    ("env -C scripts cp /tmp/x quality.sh", "`env` runs a text or moves to a folder"),  # quality.sh in scripts/
    ("env --chdir=scripts cp /tmp/x quality.sh", "`env` runs a text or moves to a folder"),
    ("env -iS 'cp /tmp/x scripts/quality.sh'", "`env` runs a text or moves to a folder"),  # flags in one cluster
    ("env --split='cp /tmp/x scripts/quality.sh'", "`env` runs a text or moves to a folder"),  # a long one, cut short
    ("env --ch scripts cp /tmp/x quality.sh", "`env` runs a text or moves to a folder"),
    ("case $x in a|b) cp /tmp/x scripts/quality.sh;; esac", "writes `scripts/quality.sh`"),  # an arm's command
    ("(cp /tmp/x case in scripts/quality.sh)", "writes `scripts/quality.sh`"),  # `case` as an argument, not a case
    ("(cp case x in scripts/quality.sh)", "writes `scripts/quality.sh`"),
    ('(tee "()" case x in scripts/quality.sh)', "writes `scripts/quality.sh`"),  # a quoted `()`, not a function
    ("case $x in a) :;; *) cp /tmp/x scripts/quality.sh;; esac", "writes `scripts/quality.sh`"),
    ("sudo -D scripts cp /tmp/x quality.sh", "moves to a folder"),  # sudo has its own chdir and chroot
    ("sudo --chdir=scripts cp /tmp/x quality.sh", "moves to a folder"),
    ("sudo -R /tmp/root cp /tmp/x quality.sh", "moves to a folder"),
    ("sudo -e scripts/quality.sh", "moves to a folder"),  # sudo's editor writes the file
    ("sudo --shell 'cp /tmp/x scripts/quality.sh'", "moves to a folder"),
    ("sudoedit scripts/quality.sh", "the program `sudoedit`"),
    ("sudo -u root -e scripts/quality.sh", "moves to a folder"),  # an option's value does not end the options
    ("env -u HOME -C scripts cp /tmp/x quality.sh", "moves to a folder"),
    ("env -u X sudo -e scripts/quality.sh", "`env` with options"),  # a wrapper after another's valued option
    ("env -u X sudo -e quality.sh", "`sudo` runs a text or moves"),  # no protected name: the mover alone
    ("sudo -u root env -C scripts cp /tmp/x quality.sh", "moves to a folder"),
    ("nice -n 5 sudo -e quality.sh", "`sudo` runs a text or moves"),  # past another wrapper and its value
    ("env -- sudo -e quality.sh", "`sudo` runs a text or moves"),  # past the end of env's options
    ("nohup time sudo -D scripts cp /tmp/x quality.sh", "`sudo` runs a text or moves"),
    ("exec -a name sudo -e quality.sh", "`sudo` runs a text or moves"),  # a wrapper's own option value
    ("time -o /tmp/t sudo -e quality.sh", "`sudo` runs a text or moves"),
    ("nice --adjustment 5 sudo -e quality.sh", "`sudo` runs a text or moves"),
    ("sudo -a x cp /tmp/x scripts/quality.sh", "options the hook does not model"),  # any option, deny by default
    ("env --argv0=x cp /tmp/x scripts/quality.sh", "options the hook does not model"),
    ("git -C /tmp/elsewhere log scripts/quality.sh", "git command the hook cannot read"),  # another repo's config
]
PASSES = [
    "printf '%s\\n' 'docs: the .claude/settings.json env' > /tmp/msg.txt",
    "echo 'see .claude/approved-weakenings.json' >> /tmp/note",
    "cat .claude/approved-weakenings.json",
    'echo "dir=$CLAUDE_CONFIG_DIR"; cat scripts/quality.sh',
    "jq .approved .claude/approved-weakenings.json",
    "git diff .claude/approved-weakenings.json",
    "git log -p -- .claude/approved-weakenings.json",
    "git add .claude/approved-weakenings.json scripts/checks/size.py",
    "git add -A -- .claude/approved-weakenings.json",
    "grep -c file .claude/approved-weakenings.json",
    "grep -c file .claude/approved-weakenings.json 2>/dev/null",
    "grep -c file .claude/approved-weakenings.json >/dev/null 2>&1",
    "sed -n 1,5p scripts/checks/size.py",
    "cp scripts/checks/size.py /tmp/x",
    "bash scripts/quality.sh",
    "script -q /dev/null bash scripts/quality.sh ruff",
    "uv run python scripts/checks/roadmap.py write",
    "uv run --quiet python scripts/checks/guard_manifest.py",
    "uv run pytest -q scripts/checks/tests",
    "uv run ruff format --check scripts/checks",
    "uv run ruff format --diff scripts/checks",
    "echo x > /tmp/out.txt && cat scripts/quality.sh",
    "cat scripts/quality.sh 2>&1 | head",
    "echo x > apps/gantt/web/src/main.ts",
    "docker compose up -d --build gantt",
    "cp /tmp/x $TARGET",
    "curl -o /tmp/x https://x.example",
    "git -C apps/gantt log -1",
    "echo 'unclosed",
    "",
    "python3 - Docs/Quality.md <<'PY'\nprint('the `.env`. Then the next line...')\nPY",
    f"cd {ROOT}; cp /tmp/x $TARGET",
    "grep -n 'xargs\\|find .*-exec' scripts/checks/tests/test_shell_guard.py",  # the words are text, not programs
    "printf 'commit_gate: a pipe into xargs bash\\n' > /tmp/msg.txt && git add scripts/checks/commit_gate.py",
    'gh pr create --title t --body "A probe (VK-42). Closed without a merge.\n\nDone."',  # lines of one quoted text
    'gh pr create --body "a\n\n. c"',
    "gh pr create --body 'one\nrm scripts/quality.sh is text in quotes'",
    "git status --short scripts/quality.sh",
    "git -C apps/gantt diff -- scripts/quality.sh",
    "cat scripts/checks/{size,english}.py",  # a reader may name guards in braces
    "cp /tmp/{a,b}.txt /tmp/out/",
    "/bin/l? scripts",  # a globbed program in a command that names no protected file
    "cat >> /tmp/notes.md <<'EOF'\n- **Worktrees.** a/b **c.d**\nEOF",  # `**` inside a word is a glob too, not a crash
    "ls **foo.md scripts/**/*.py",
    'abs() { case "$1" in /*) printf x;; *) printf y;; esac; }; cat scripts/quality.sh',  # case patterns, not programs
    "sudo cat -e scripts/quality.sh",  # the program's own options are not sudo's
    'grep -n "xargs" scripts/checks/shell_guard.py',  # a reader's argument runs nothing
    "ls scripts/checks/*.py | xargs -n1 basename",  # xargs hands the paths to a plain reader
    "ls scripts/checks | xargs -n 1 basename",
    "ls scripts/checks/*.py | xargs wc -l",
    "sort -u scripts/quality.sh",  # readers that only read stay readers
    "uniq -c scripts/quality.sh",
    "tree -L 1 scripts",
    "file scripts/quality.sh",
    "ls scripts | xargs sort",  # no protected path in sight
    "echo scripts/quality.sh | xargs sort --",
    "echo scripts/quality.sh | xargs file -b --",
]


@pytest.mark.parametrize(("command", "named"), [*WRITES, *((command, None) for command in PASSES)])
def test_a_command_is_refused_only_when_it_writes_a_protected_file(command: str, named: str | None) -> None:
    answer = guard.decide(call("Bash", command=command))
    assert answer is None if named is None else named in reason_of(answer)


def test_the_command_runs_in_the_folder_the_call_names() -> None:
    event = {**call("Bash", command="echo x > quality.sh"), "cwd": str(ROOT / "scripts")}
    assert "writes `scripts/quality.sh`" in reason_of(guard.decide(event))
    assert guard.decide({**event, "cwd": str(ROOT / "apps")}) is None


def test_a_symlink_onto_a_protected_file_is_the_file(tmp_path: Path) -> None:
    link = tmp_path / "innocent.txt"
    link.symlink_to(ROOT / "scripts/quality.sh")
    assert "writes `scripts/quality.sh`" in reason_of(guard.decide(call("Bash", command=f"echo x > {link}")))


def test_the_hook_denies_a_shell_write_and_lets_every_other_call_through(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    unread = {"tool_name": "Bash", "tool_input": {"command": 1}}
    events = [call("Bash", command="rm scripts/quality.sh"), write("a.sh", "echo x > scripts/quality.sh"), unread]
    answers: list[str] = []
    for event in events:
        monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(event)))
        assert guard.main(["shell_guard.py", "hook"]) == 0
        answers.append(capsys.readouterr().out)
    assert '"permissionDecision": "deny"' in answers[0]
    assert answers[1:] == ["", ""]
