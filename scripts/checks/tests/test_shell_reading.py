"""The shell guard reads a line as bash does (VK-51): reserved words, case patterns, git's config reads, wrapper
values, and globs matched as text, never walked on disk."""

from __future__ import annotations

from pathlib import Path

import pytest
import shell_globs
import shell_guard as guard
from guarded import relative
from hookcalls import call, reason_of
from repo import ROOT

WRITES = [
    # a reserved word (`do`, `then`, `{`) stands before the command, never as its program
    ("for x in a; do rm scripts/quality.sh; done", "writes `scripts/quality.sh`"),
    ("if true; then cp /tmp/x scripts/quality.sh; fi", "writes `scripts/quality.sh`"),
    ("while true; do tee scripts/quality.sh < x; done", "writes `scripts/quality.sh`"),
    ("{ cp /tmp/x scripts/quality.sh; }", "writes `scripts/quality.sh`"),
    ("echo; case $x in a) for v in in; do cp /tmp/x scripts/quality.sh; done;; esac", "writes `scripts"),
    ("case $x in in|a) cp /tmp/x scripts/quality.sh;; esac", "writes `scripts/quality.sh`"),  # `in` as a pattern
    ("case $x in\na | b) cp /tmp/x scripts/quality.sh;;\nesac", "writes `scripts/quality.sh`"),  # over lines
    ("for d in scripts; do echo x > $d/quality.sh; done", "a write the hook cannot read"),
    # `git config` that sets a value or names an alias is still refused next to a protected file
    ("git config --get x.y; git config core.pager 'tee scripts/quality.sh'", "git command the hook cannot read"),
    ("git config --get-regexp alias --add alias.t checkout scripts/quality.sh", "git command the hook cannot read"),
    ("git config user.name get; cat scripts/quality.sh", "git command the hook cannot read"),  # sets it to `get`
    ("git config core.hooksPath x; cat scripts/quality.sh", "git command the hook cannot read"),
    ("git -c alias.x=checkout x -- scripts/quality.sh", "git command the hook cannot read"),
    # a wrapper's option value the hook cannot read may split into options of its own (`-S text`)
    ("env -u $X cp /tmp/x quality.sh", "an option value the hook cannot read (`$X`)"),
    ("sudo -u `id -un` cp /tmp/x quality.sh", "an option value the hook cannot read"),
    ("env -u -S 'cp /tmp/x scripts/quality.sh'", "an option value the hook cannot read (`-S`)"),
    ("sudo -u -e quality.sh", "an option value the hook cannot read (`-e`)"),
    # a glob is matched as text against the repository's files
    ("rm scripts/check?/*.py", "writes `scripts/checks/"),
    ("cp /tmp/x .claude/worktrees/w/scripts/qual*.sh", "writes `scripts/quality.sh`"),  # a worktree is the repo
    # review: a quoted reserved word is a plain word, never a `case` that hides the next command
    ('"case" x in; cp /tmp/x scripts/quality.sh', "writes `scripts/quality.sh`"),
    ("\\case x in\ncp /tmp/x scripts/quality.sh", "writes `scripts/quality.sh`"),
    ("c''ase x in; chmod 777 scripts/quality.sh", "writes `scripts/quality.sh`"),
    ("true && 'case' x in && cp /tmp/x scripts/quality.sh", "writes `scripts/quality.sh`"),
    ("case $y in x) ;; esac; 'case' z in; cp /tmp/x scripts/checks/size.py", "writes `scripts/checks/size.py`"),
    ("'case' x in; echo hi > .claude/settings.json", "only the owner"),
    ('tee x "|" scripts/quality.sh', "writes `scripts/quality.sh`"),  # a quoted `|` is a word, not a pipe
    # review: a `case` inside `$(...)` or backquotes, whose pattern's `)` is not the substitution's end
    ("echo $(case a in a) cp /tmp/x scripts/quality.sh;; esac)", "writes `scripts/quality.sh`"),
    ("echo $(case x in (a) cp /tmp/x scripts/quality.sh;; esac)", "writes `scripts/quality.sh`"),
    ("echo `case x in a) cp /tmp/x scripts/quality.sh;; esac`", "writes `scripts/quality.sh`"),
    # review: `function`, `coproc`, `select` open compound commands too
    ("function f { cp /tmp/x scripts/quality.sh; }; f", "writes `scripts/quality.sh`"),
    ("function a$ () { cp /tmp/x scripts/quality.sh; }; a$", "writes `scripts/quality.sh`"),
    ("coproc cp /tmp/x scripts/quality.sh", "writes `scripts/quality.sh`"),
    ("select x in a; do cp /tmp/x scripts/quality.sh; done", "writes `scripts/quality.sh`"),
    # review: brackets as bash reads them: `]` first is a literal, POSIX classes, `!` and `^`
    ("cp /tmp/x scripts/quality.s[]h]", "writes `scripts/quality.sh`"),
    ("cp /tmp/x .claude/settings.j[]s]on", "only the owner"),
    ("cp /tmp/x scripts/qualit[[:alpha:]].sh", "writes `scripts/quality.sh`"),
    ("cp /tmp/x scripts/quality.s[[:lower:]]", "writes `scripts/quality.sh`"),
    ("cp /tmp/x scripts/quality.s[!x]", "writes `scripts/quality.sh`"),
    ("cp /tmp/x scripts/quality.s[^x]", "writes `scripts/quality.sh`"),
    # review: a value set before a program is a place it may write: a protected one is refused
    ("COVERAGE_FILE=scripts/quality.sh uv run pytest --cov", "writes `scripts/quality.sh`"),
    ("X=scripts/quality.sh true", "writes `scripts/quality.sh`"),
    ("TMPDIR=scripts/checks mktemp", "writes `scripts/checks`"),
    # review: `trash` and `srm` delete what they name
    ("trash scripts/quality.sh", "writes `scripts/quality.sh`"),
    ("srm scripts/quality.sh", "writes `scripts/quality.sh`"),
    # review: an expansion inside a word under a protected folder may spell a protected file
    ("cp /tmp/x scripts/quality.s$(echo h)", "a write the hook cannot read"),
    ("cp /tmp/x scripts/checks/$name.py", "a write the hook cannot read"),
    ("cp /tmp/x \"$(printf 'scripts/quality.%s' sh)\"", "a write the hook cannot read"),
    ("cp /tmp/x ${x}ipts/quality.sh", "a write the hook cannot read"),
    # review 2: text glued after a substitution is the same word; `$PWD` is the folder the command runs in
    ("cp /tmp/x scripts/$(printf q)uality.sh", "a write the hook cannot read"),
    ("cp /tmp/x scripts/`printf q`uality.sh", "a write the hook cannot read"),
    ("X=$(cp /tmp/x scripts/quality.sh", "`$(...)` is a write the hook cannot read"),  # a `$(` never closed
    ("cp /tmp/x $PWD/scripts/quality.sh", "a write the hook cannot read"),
    ('cp /tmp/x "${PWD}/scripts/quality.sh"', "a write the hook cannot read"),
    ("cp /tmp/x $d/quality.sh", "a write the hook cannot read"),
    # review 2: `$'...'` is read as bash reads it: `\'` does not end it
    ("echo $'\\'' ; cp /tmp/x scripts/quality.sh #'", "writes `scripts/quality.sh`"),
    ("echo $'\\'' ; echo hi > .claude/settings.json #'", "only the owner"),
    ("cp /tmp/x scripts/$'quality.sh'", "writes `scripts/quality.sh`"),
    ("cp /tmp/x scripts/$'\\x71'uality.sh", "writes `scripts/quality.sh`"),  # `\x71` is `q`
    # review 2: equivalence classes and collating symbols in brackets
    ("cp /tmp/x scripts/quality.s[[=h=]]", "writes `scripts/quality.sh`"),
    ("cp /tmp/x scripts/quality.s[[.h.]]", "writes `scripts/quality.sh`"),
    # review 3: a glob outside the repository the hook cannot follow, whose last part may name a guard
    ("cp /tmp/x /tmp/*/lnk*/quality.sh", "a write the hook cannot read"),
    ("cp /tmp/x /tmp/*/settings.j*", "a write the hook cannot read"),
    # review 3: `$'...'` escapes are decoded as bash does; one it cannot decode is unread
    ("cp /tmp/x $'\\x73cripts/quality.sh'", "writes `scripts/quality.sh`"),
    ("cp /tmp/x $'scripts/quality\\x2esh'", "writes `scripts/quality.sh`"),
    ("cp /tmp/x $'scripts/quality.s\\150'", "writes `scripts/quality.sh`"),
    ("cp /tmp/x $'scripts/quality.\\u0073h'", "writes `scripts/quality.sh`"),
    ("cp /tmp/x $'scripts/\\q\\cAuality.sh' scripts/quality.sh", "writes `scripts/quality.sh`"),  # `\q` stays `\q`
    # review 3: `~+` is the command's folder; `~-` and an unknown `~name` cannot be read, and never crash the hook
    ("cp /tmp/x ~+/scripts/quality.sh", "writes `scripts/quality.sh`"),
    ("cp /tmp/x ~-/scripts/quality.sh", "a write the hook cannot read"),
    ("cp /tmp/x ~no-such-user-vikha/x", "a write the hook cannot read"),
    ("rm ~no-such-user-vikha/x", "a write the hook cannot read"),
    # review 4: a glob in a folder outside the repository is never followed: a write there cannot be read
    ("cp /tmp/x /tmp/*/notes.txt", "a write the hook cannot read"),
    ("cp /tmp/quality.sh /tmp/*/lnk", "a write the hook cannot read"),
    ("rsync -a /tmp/d/ /tmp/*/lnk/", "a write the hook cannot read"),
    ("tar -C /tmp/*/lnk -xf /tmp/e.tar", "a write the hook cannot read"),
    # review 4: a NUL ends the word, as bash does; a lone surrogate or a code past Unicode cannot be read
    ("cp /tmp/x $'scripts/quality.sh\\0junk'", "writes `scripts/quality.sh`"),
    ("cp /tmp/x $'scripts/quality.sh\\c@x'", "writes `scripts/quality.sh`"),
    ("cp /tmp/x $'scripts/quality.sh\\uD800'", "a write the hook cannot read"),
    ("cp /tmp/x $'scripts/quality.\\U7FFFFFFFsh'", "a write the hook cannot read"),
    # review 4: `${HOME:-x}` is the home folder when it is set
    ("cp /tmp/x ${PWD:-/u}/scripts/quality.sh", "a write the hook cannot read"),
    ("cp /tmp/x ${PWD:+/u}/scripts/quality.sh", "a write the hook cannot read"),
    # review 5: a delete through an unfollowed glob asks, unless its last part may name a guard or ends in `/`
    ("rm -rf /tmp/build-*/quality.sh", "a write the hook cannot read"),
    ("rm -rf /tmp/build-*/cache/", "a write the hook cannot read"),
]
PASSES = [
    "cp /tmp/x /tmp/notes/*.txt",  # a glob only in the last part of a folder outside the repository
    "python3 -c 'print(\"%s.%s\" % (1, 2))'",  # a format in inline code is no path
    "node -e 'console.log(\"%s.%s\", 1, 2)'",
    "cd ~ && ls",
    "cp /tmp/x /tmp/$'\\UFFFFFFFF'",  # past the last character: unread, but outside the repository
    "git -C . config --get-regexp credential",
    "git config --get user.name && cat scripts/quality.sh",
    "git config --list --show-origin; git config --get-all --local x.y; cat scripts/quality.sh",
    "git config get user.name; cat scripts/quality.sh",
    'for d in a b; do [ -d "$d/.git" ] && { git -C "$d" config --local --get-regexp credential; }; done',
    'for d in . apps; do { git -C "$d" config --list --show-origin; }; done',
    'for w in .claude/worktrees/*; do git -C "$w" log --oneline main..HEAD | head -3; git -C "$w" status -s | wc -l; done',
    "{ cat scripts/quality.sh; }",
    'case "$1" in a | /*) printf x;; esac; cat scripts/quality.sh',  # a pattern after `|` is text, not a program
    'case "$1" in\n(a | /*) printf x;;\nesac; cat scripts/quality.sh',
    # text in a sed, grep or awk script is no path glob, and no glob is walked from `/` or the home folder
    "sed -n '/\\/\\*\\*/,/\\*\\//p' scripts/checks/size.py",
    "grep -n '/**' scripts/quality.sh",
    "awk '/^\\/\\*\\*/ {print}' scripts/checks/size.py > /tmp/out",
    "ls ~/**/x.md; cat scripts/quality.sh",
    # an unread value set for one program counts as a place written, unless the variable never names one
    "TEST_DATABASE_URL=$(supabase status -o env | grep DB_URL) uv run pytest scripts/checks",
    "nice -n -5 cat scripts/quality.sh",  # nice's value may start with `-`: a niceness, not an option
]


def answer_to(line: str) -> str | None:
    """The shell guard's answer to a Bash call of the line, run from the repository's top."""
    return guard.decide({**call("Bash", command=line), "cwd": str(ROOT)})


@pytest.mark.parametrize(("command", "named"), WRITES)
def test_a_write_hidden_in_a_compound_command_is_refused(command: str, named: str) -> None:
    assert named in reason_of(answer_to(command))


@pytest.mark.parametrize("command", PASSES)
def test_a_read_bash_spells_differently_passes(command: str) -> None:
    assert answer_to(command) is None


def test_no_glob_is_ever_walked_on_disk(monkeypatch: pytest.MonkeyPatch) -> None:
    def walked(*_: object, **__: object) -> None:
        raise AssertionError("a glob was walked on disk")

    monkeypatch.setattr(Path, "glob", walked)
    monkeypatch.setattr(Path, "rglob", walked)
    code = "python3 - <<'PY'\nimport glob\nprint(glob.glob('/**/x'), glob.glob('**/*.py'))\nPY"
    assert "writes `scripts/checks/" in reason_of(guard.decide(call("Bash", command=code)))
    assert guard.decide(call("Bash", command="sed -n '/\\/\\*\\*/,/\\*\\//p' /tmp/a.ts")) is None


def test_a_glob_matches_as_bash_spells_it() -> None:
    assert shell_globs.regex("scripts/*.sh").fullmatch("scripts/quality.sh")
    assert not shell_globs.regex("scripts/*.sh").fullmatch("scripts/checks/x.sh")  # `*` stays in its folder
    assert not shell_globs.regex("*").fullmatch(".git")  # nor does it take a leading dot
    assert shell_globs.regex("**/x.py").fullmatch("a/b/x.py")
    assert shell_globs.regex("**/x.py").fullmatch("x.py")
    assert shell_globs.regex("a/[bc]?.md").fullmatch("A/cd.md")  # case ignored, as the disk does
    assert not shell_globs.regex("a/[bc]?.md").fullmatch("a/c/.md")


def test_a_glob_cannot_be_matched_when_git_cannot_list_the_files(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setitem(shell_globs.LISTED, ROOT, shell_globs.Unlisted("git is gone"))
    assert "a write the hook cannot read" in reason_of(guard.decide(call("Bash", command="cp a scripts/*.sh")))


def test_the_list_of_files_fails_closed(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    assert isinstance(shell_globs.listed(tmp_path), shell_globs.Unlisted)  # no repository: no list, no match
    paths = shell_globs.listed(ROOT)
    assert not isinstance(paths, shell_globs.Unlisted)
    assert "scripts/quality.sh" in paths
    monkeypatch.setattr(shell_globs, "LIST_SECONDS", 0)
    late = shell_globs.listing(ROOT)
    assert isinstance(late, shell_globs.Unlisted)
    assert late.why.endswith("'ls-files', '-co', '-z', '--exclude-standard']' timed out after 0 seconds")


def test_a_glob_elsewhere_matches_no_file_of_the_repository() -> None:
    assert shell_globs.matched("/opt/notes/*.txt", ROOT, ROOT) == []
    assert shell_globs.matched("/opt/*/quality.sh", ROOT, ROOT) is None  # not followed, and it names a guard
    assert shell_globs.matched(f"{ROOT.parent}/*/scripts/quality.sh", ROOT, ROOT) == [str(ROOT / "scripts/quality.sh")]


def test_a_worktree_folder_is_the_repository_not_a_file_with_no_name() -> None:
    assert relative(str(ROOT / ".claude/worktrees/any"), ROOT) == "."


def test_a_glob_through_a_link_into_the_repository_is_matched_where_it_lands(tmp_path: Path) -> None:
    link = tmp_path / "innocent"
    link.symlink_to(ROOT / "scripts")
    assert "writes `scripts/quality.sh`" in reason_of(answer_to(f"cp /tmp/x {link}/qual*.sh"))
    assert "writes `scripts/quality.sh`" in reason_of(answer_to(f"cp /tmp/x {tmp_path}/inno*/qual*.sh"))
    assert "writes `scripts/quality.sh`" in reason_of(answer_to(f"cp /tmp/x {tmp_path}/innocen?/quality.sh"))


def test_the_data_volume_spelling_of_a_path_is_the_path() -> None:
    assert relative(f"/System/Volumes/Data{ROOT}/scripts/quality.sh", ROOT) == "scripts/quality.sh"
    assert "writes `scripts/quality.sh`" in reason_of(
        answer_to(f"cp /tmp/x /System/Volumes/Data{ROOT}/scripts/qual*.sh")
    )


def test_a_worktree_guards_the_main_copy_as_its_own() -> None:
    main = ROOT.parents[2] if ROOT.parent.name == "worktrees" else ROOT
    assert relative(str(main / "scripts/quality.sh"), ROOT) == "scripts/quality.sh"
    assert "writes `scripts/quality.sh`" in reason_of(answer_to(f"cp /tmp/x {main}/scripts/qual*.sh"))


def test_a_glob_in_a_real_folder_above_a_link_fails_closed(tmp_path: Path) -> None:
    (tmp_path / "real0").mkdir()
    (tmp_path / "real0/innocent").symlink_to(ROOT / "scripts")
    deeper = f"{tmp_path}/rea*/innocent/quality.sh"  # `real0` is a folder, not a link: never read
    assert "a write the hook cannot read" in reason_of(answer_to(f"cp /tmp/x {deeper}"))


def test_home_is_read_before_a_path_into_the_repository(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("HOME", str(ROOT.parent))
    tail = f"{ROOT.name}/scripts/quality.sh"
    # a plain `$HOME` is read (VK-63 point 24) and the file named; a default form stays a write the hook cannot read
    for target in (f"$HOME/{tail}", f"${{HOME}}/{tail}"):
        assert "it writes `scripts/quality.sh`" in reason_of(answer_to(f"cp /tmp/x {target}"))
    # a quote or another expansion on the line may set HOME (point 30): the home is not read there
    for target in (f'"${{HOME}}/{tail}"', f'"${{HOME:-/u}}/{tail}"', f"${{HOME-/u}}/{tail}"):
        assert "a write the hook cannot read" in reason_of(answer_to(f"cp /tmp/x {target}"))


@pytest.mark.parametrize("escape", ["\\0", "\\c@", "\\x00", "\\uD800", "\\uDFFF", "\\UFFFFFFFF", "\\U7FFFFFFF"])
def test_no_decoded_escape_crashes_the_hook(escape: str) -> None:
    assert '"permissionDecision": "deny"' in (answer_to(f"cp /tmp/x $'scripts/quality.sh{escape}'") or "")


def test_a_byte_escape_names_another_file() -> None:
    assert answer_to("cp /tmp/x $'scripts/quality.sh\\377'") is None  # `quality.shÿ`: no guard


def test_a_delete_through_an_unfollowed_glob_is_put_to_the_owner() -> None:
    for line in ("rm -rf /tmp/pytest-of-*/pytest-current", "rm -rf /tmp/build-*/cache"):
        assert '"permissionDecision": "ask"' in (answer_to(line) or "")


def test_a_word_led_by_an_unread_expansion_is_matched_as_an_absolute_path_too(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("HOME", str(ROOT.parent))
    for home in ("${HOME%/}", "${HOME:+x}", "${HOME/a/a}", "${HOMEX:-$HOME}", f"${{PWDX:-/u}}/{ROOT.parent.name}"):
        target = f'"{home}/{ROOT.name}/scripts/quality.sh"'
        assert "a write the hook cannot read" in reason_of(answer_to(f"cp /tmp/x {target}"))
