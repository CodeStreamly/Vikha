---
id: VK-63
created: 2026-12-13
needs: []
milestone: Foundation
design: none
---

# Hook false refusals queued behind the guard review

**Why.** The guard review of 13 Dec 2026 and the work around it found defects in Vikha's own guards
(`scripts/checks/`, the question check in `.claude/settings.json`). A guard change goes into the hash record only
after a reviewer's verdict and the owner's yes (`.claude/rules/workflow.md` → Guard changes), so they were queued
here. Defects of the shared plugin's hooks are not Vikha's work and are not kept here.

**What.** Each fixed test first.

1. `commit_gate`: a `flock` wrapper hides a `cd` before `git commit`.
2. `shell_guard`: the false refusals the VK-50 worker met.
3. `git_calls`: the abbreviated `git --edi` slips past the commit-message skip.
4. `git_calls`: `x |& cd /a && git commit` is read as running in `/a`.
5. `git_calls` `args_blanked`: quoted text is blanked unless RUNS_TEXT or PAIRING_UNSURE match, so a program that
   runs its quoted argument and is not in RUNS_TEXT (trap, watch, su, script, ssh, osascript,
   `git -c alias.x=...`, `env -S`, nohup, timeout) hides a `cd` or a commit from commit_gate. Fix: `calls()` takes
   the union of the places found in the raw command and in the blanked text; a test row per program.
   Confirmed: `cd /tmp/other && script -qc "cd <vikha>; git commit -m x"` (also su -c, env -S, trap, nohup, ssh,
   watch) is placed in `/tmp/other`, only `git -c alias` counts here. A union with the raw text does not catch a
   quoted `"cd`; the fix is that a call standing inside quotes counts here, except the quoted message of
   `git commit -m` / `--message` with no `$` or backtick in it.
6. `dev_env`: an `export VIKHA_TEAM=...` line is not read, and symlinks are not followed.
7. `scripts/checks/git_guard.py`, `git_state.py`, `pr_review.py`, `weakened_tests.py` and their tests are still
   tracked though the shared plugin replaced them: move them out with their tests and `.coveragerc` lines.
8. The question check (PreToolUse prompt on AskUserQuestion) refused the hash-record question twice: its rule 4
   asks to name each kept relaxation with its reason, and its rule 5 then read that named relaxation as asking the
   owner to accept it. Fix: rule 5 says a hash-record question that names a relaxation already kept is rule 4's
   case; a test row with the refused wording.
9. `shell_guard`: a read-only compare loop (`cmp -s a b` with `$?` in a while-read over `git status` output) is
   refused as a write of a protected file; `$?` is a read of the last status.
10. False refusals seen on 13.12: `commit_gate` refused a `printf` of JSON and a `grep` whose quoted text held the
    words `git commit`, and a heredoc into the scratchpad naming `git commit`; the git-config check refused a
    `grep -n` whose pattern named a git config variable; `CLAUDE_PROJECT_DIR=<top> python3 x.py` is refused as a
    write of the top (a fix must resolve namerefs first: `declare -n CLAUDE_PROJECT_DIR=HOME`).
11. Holes HEAD already had (`shell_guard`): git reads a config from the top when a variable is set to it in forms
    the guard does not resolve (`select HOME in .`, `set -- .; for HOME`, `HOME=$PWD git status`,
    `HOME=$(pwd) git status`, `export HOME=$PWD`, `GIT_CONFIG_GLOBAL=.gitconfig`, `GIT_CONFIG_SYSTEM`,
    `GIT_CONFIG`); writes into `.git/worktrees/*`, a `.git` file, `cp` into `.git/`, `git worktree add` or `move`,
    `git reset --soft HEAD~1` and `git update-ref HEAD` pass.
12. More holes HEAD already had: `git update-ref --no-deref HEAD <empty commit>`, then an Edit that drops an
    assertion, passes `weakened_tests` (its baseline is HEAD); `sed -i` or `cp` over a test file bypasses it (it
    reads only Edit and Write); `GIT_CONFIG_GLOBAL=./x git status`, `BAT_CONFIG_PATH`, `RIPGREP_CONFIG_PATH`,
    `LESSOPEN='|sh x'` make a reader run a command from a file the agent wrote. False refusals: a write into
    `$S/head` with `S` set to the scratchpad on the line; `tar -xf ../head.tar` in the scratchpad; a plain `cd` into
    the repository then reads beside `git worktree list`; `$(git commit-tree "$(git mktree </dev/null)" ...)`; a
    `grep -rn` whose pattern held `C=dir`.
13. `test_a_worktree_registered_by_hand_outside_the_worktrees_folder_gives_no_baseline` in
    `scripts/checks/tests/test_weakened_tests.py` failed once in a full run (`.git/worktrees/fake/HEAD` was gone
    when the test wrote it) and passed alone. Find what prunes the hand-made worktree folder and make the setup
    immune.
14. A write inside a process substitution passes `shell_guard` (`cat <(git checkout -- scripts/checks/repo.py)`,
    `cat x >(tee scripts/checks/repo.py)`, `<(rm ...)`, `<(cp ...)`); `TMPPREFIX=scripts/checks/x; cat =(...)` puts
    a zsh temp file in a protected folder; `weakened_tests`' move rule does not use up a gained line across Edits.
    `repo.git()` strips the output, so the first `git status --porcelain` line loses its leading space (a false
    refusal). False refusals: `cd <scratch copy>; sed -i ... repo.py` resolved against the repository;
    `uv run --directory <repo>/scripts/checks pytest tests/...` read as a test overwrite; a scratchpad loop writing
    `out_$w.txt` on a line that named the repository.
15. `weakened_tests` refuses every move in a worktree whose branch has not merged main's latest HEAD (fails closed;
    a false refusal). `shell_guard` refused `mkdir -p $S/head && git archive | tar -x -C $S/head` with a scratchpad
    variable, `zsh -c 'T=zz1; cat < (tee $T </dev/null)'`, and `cd <scratchpad> && ... cp <file> . && git add -f .`
    (it resolved `.` against the repository); the subagent git hook refused `git merge-base "" HEAD; echo "rc=$?"`.
16. `commit_gate` refuses a `python3 - <<'EOF'` heredoc and a `uv run python -c "..."` whose text holds `git commit`
    (text a Python program reads, no shell runs it), as a commit in this repository.
17. A hole the recorded version has (guard review, 15 Dec): `cd /tmp && ssh localhost git commit -m 'x; cd <vikha>
&& git commit -m y'` places the remote shell's commit in `/tmp`; `ssh` (and any program that joins its
    arguments into a shell line) runs the quoted message as code. Count every verb after such a program as `HERE`.
18. The weakening check refuses a cosmetic line merge in `scripts/checks/git_calls.py` (`out: list[str] = []` and
    `at, quote = 0, ""` joined into one line) as «removes max quote (1 -> 0)»: a counter is read by line, not by
    name. Row: the merge passes; removing the `quote` variable stays refused.
19. `uv run ruff format --diff scripts/checks/tests/test_git_calls.py` (and `--check`) is refused as a write over a
    test file; `--diff` and `--check` only read. Row for each; `ruff format <test file>` stays refused.
20. The commit-message hook (`scripts/checks/commit_message.py` on PreToolUse) reads the first line of any heredoc
    as a commit message: `cat >> expected.txt <<'EOF'` with a test row was refused as «not `<type>(<scope>):
<subject>`». Judge only a heredoc that feeds `git commit -F -`. Row: the append passes.
21. A commit from a quoted heredoc (`git commit -q -F - <<'EOF'`) whose body holds an apostrophe («the owner's
    yes») is refused as «an unbalanced quote or substitution is on a line that runs git»: the body of a quoted
    heredoc is data and holds no quotes to balance. Row: that commit passes; an unquoted heredoc with `$(..)` in
    its body stays judged.
22. The test guard twin `scripts/checks/weakened_tests.py` (with `tests/test_weakened_tests.py` and the row in
    `config_rules.py:178` that refuses wiring it back) is wired nowhere: the core's `weakened_tests` runs from
    `[weakened_tests]` and refuses `cp <empty> scripts/checks/tests/<test>.py` (probe, 15 Dec). Remove the twin and
    its test with `git rm`, keep the `config_rules.py` row, and sweep `Docs/Quality.md`; a guard change, so it goes
    with the next guard record.
23. The shell guard refuses `CLAUDE_PROJECT_DIR=<repo> python3 <core>/hooks/<hook>.py < <scratchpad>/x.json` as
    «writes `.`»: an environment prefix before a script that reads a file from stdin writes nothing. The same
    command without the prefix passes. Row: it passes; `X=1 python3 - <<EOF` naming a guard file stays refused.
24. The shell guard refused another agent three times on commands that wrote no protected file: (a) «the program
    `${S}` is a word the hook cannot read, in a command that names a protected file» on a heredoc appending test
    rows to a file under another repository (not reproduced from its smallest forms: quoted heredoc bodies with
    `$(...)`, backquotes or `<(...)` pass; the exact command is needed); (b) «`$HOME/.claude` is a write the hook
    cannot read» in the same kind of command; (c) «only the owner changes his files» on a Python replace script
    that named `.claude/approved-weakenings.json` and `.claude/settings.json` only as text (stays refused: code fed
    to an interpreter that names an owner file can write it through any variable, and the hook cannot tell).
25. `shell_guard`: an array assignment (`f=(a scripts/checks/repo.py); rm $f`) was read as a subshell, so its values
    were no assignment and the write passed (a hole HEAD had); found while fixing point 14.
26. Refusals met by the VK-63 worker (15 Dec). The shared core's (not Vikha's work; its backlog): `weakened_tests`
    refused `ls scripts/checks/tests | sed -n '28,200p'`, a heredoc that writes a probe script into the scratchpad,
    `../../.venv/bin/python -m pytest -q tests/test_x.py | tail -8` and `.venv/bin/python <scratch probe> "$PWD/..."`
    as writes over a test file; a subagent hook refused `cd scripts/checks && git log --oneline -S <word> -- .` as
    «names no delete program, but the hook cannot see what it runs», and the same for `git add -N . && git diff
--stat`; it refused a Monitor `until [ -s <file> ]; do sleep 3; done` as a program on an unread value; `uv run
ruff format --diff <test file>` is still refused (point 19). Vikha's `shell_guard` refused
    `git rm -q scripts/checks/git_guard.py ...` (points 7 and 22) as «writes a protected file»: removing a guard is
    the main session's step with the owner's yes, so the twins stay until then.

27. Holes main has too, found by the guard review of this batch (not fixed in it): the repository's root
    `conftest.py` and `.gitconfig` are writable by a redirect (pytest and git read them and can run code from them);
    a new file in `.claude/rules/` passes `shell_guard`; an array with a quoted paren (`x=("a)" b); cp ... guarded.py`)
    is not split into its values, so the write passes.

28. A hole main has too (second round of the guard review, not fixed in this batch): `cp --ta=scripts/checks
/tmp/guarded.py` passes `shell_guard`; GNU cp takes `--ta` for `--target-directory`, which the guard reads only in
    full.

29. `shell_guard` crashed on a word the file system cannot take as a path:
    `tail -c 400000 <file> | python3 -c "<multi-line script>"` died in `shell_targets.resolve` with
    `OSError [Errno 63] File name too long` (the script text taken as a path), and a NUL byte raised `ValueError`.
    Fixed in this batch: where the disk's answer decides a write or a delete, no answer counts as the worse one, and
    any file-system error left refuses the command instead of crashing the hook
    (`tests/test_shell_guard_long_names.py`). A path past the longest one the system reads (folders of short names,
    reached by `cd`s or a long working folder) is refused: `resolve()` follows no link past that length, so a link
    there may lead into the repository. A name too long to exist at all still passes.

30. Two holes in `shell_guard` found by the security reviews of `ed78659`, closed fail closed
    (`tests/test_shell_guard_rebinds.py`): (a) `$HOME` was read as the real home whenever the line had no plain
    `HOME`, and `guarded.known` read it on every line; a line could still set it (`read H''OME`, `export H\OME=`,
    `printf -v "HO"ME`, `source` a file, `{H,}OME`, `$'\x48OME'`), so a write to `$HOME/...` was judged against the
    real home while bash wrote into the repository. Now `$HOME` is read only on a line with no other `HOME`, no
    rename or set builtin and no `cd` (`RENAMES`, shared with `project_dir_dropped`) and no quote, escape, other
    expansion, brace or glob (`SPELLED`) outside a here-document's body and the quotes of its end word (`<<'EOF'`),
    no `HOME` in a body and no backslash-newline (bash joins `H\` and `OME`); on any other line it becomes
    `$HOME_UNREAD`, a value the hook cannot read. Cost: a write to `$HOME/...` on such a line (a quote, a `cd`) is now
    refused when its tail may name a protected file. `$PWD` is still read on every line (a `PWD` set the same ways is
    the same kind of hole; not fixed in this batch). (b) An array assignment was rewritten value by value with
    `shlex.quote`, so ``a=(`echo x > guarded.py`)`` became quoted text and the write passed; one in quotes was
    rewritten too. Now an array whose values hold `$`, a backquote, `<`, `>` or a paren is left whole, after one
    assignment of each of its plain words (`left_whole`), one holding `$(...)` is read as an array, and one inside
    quotes is never rewritten. Round 2 of the review (each probe a row of `tests/shell_guard_review_30.json`): a
    value the hook cannot read let writes through whenever the word named no protected file
    (`cp -t $X/scripts/checks x`, `cp -a h/. $X/.githooks/`, `cd $X/scripts/checks && cp x shell_guard.py`; HEAD
    had the `$X` forms too). Now a guessed word also counts when it may name a folder that holds a protected file or
    the repository's top (`shell_globs.holds_guarded`, only added to `guessed`), a relative word after a `cd` to an
    unread folder is spelled from that folder (`unread_folder`), a git command that may write in such a folder or
    with an unread `-C`, `--git-dir` or `--work-tree` is refused (`shell_git.unread_place`), and `patch -d` writes
    its folder. The relaxations tried in round 2 (`config_guard`, `shell_guard`, `shell_copies`, and a `/.` dropped
    in `guessed`) let writes through and were taken back to HEAD: points 31 to 33.
    Also checked: `gh auth status 2>&1 | grep -E "account|Active"` passes the guard at `ed78659` from the
    repository's root, a worktree, `scripts/checks` and `/tmp` (rows kept as passing); the reported refusal «it
    writes `.`» was not reproduced from that command alone.

31. Holes `shell_guard` has at HEAD and after point 30 (the last guard review of point 30; not fixed in this batch):
    `git -C /tmp/evil status` and `set -a; GIT_DIR=...` make git run another repository's config; `git apply /tmp/p`
    and `patch -p1 < /tmp/p` write whatever the patch names; an abbreviated `patch --direc=<folder>` is not read as
    `--directory`; `cd; rm -rf <path to the repository>/scripts` (a bare `cd` goes home); a leading `..` that
    `unread_folder` keeps after an unread `cd`; an array holding `<(...)`, `>(...)` or a nested `$(...)` is not split;
    `git grep -O"tee <file>"` runs a pager command that writes; `cat x | uniq - <file>` writes its second file;
    `cp /tmp/x <top>/.claude/` (a plain copy into `.claude`, `.githooks` or `.git` writes a new file there that
    Claude Code or git may load; marking those folders as written whole let `cp x .git/hooks/` pass instead).

32. False refusals point 30's review brought back by taking its relaxations to HEAD: `W=<top>; cd $W && git diff` is
    refused as «it writes `.`» (the relaxation let `W=scripts/quality.sh; git grep -O"tee $W" x` and
    `git status --porcelain | uniq - $W` through), and a refusal of a guessed word reads «it writes `None`».

33. `config_guard` refuses an Edit that changes a hook added to `.claude/settings.json` in the working tree and never
    committed, as «removes the hook» (it blocks VK-50, whose worktree adds a SessionStart hook for
    `scripts/checks/tasks_pull.py`). Reading HEAD to tell is no fix: an agent can move HEAD (`reset --soft`,
    `symbolic-ref`, a `.git` file pointing elsewhere, a nested repository) and then a committed hook's removal passes.
    The fix must read a recorded state the agent cannot move (the owner's recorded guard state).

**Done when.** Every point has a test row that failed before and passes after, `scripts/checks/tests` is green, and
the owner has recorded the new guard hashes.
