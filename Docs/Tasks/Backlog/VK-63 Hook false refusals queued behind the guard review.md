---
id: VK-63
created: 2026-12-13
needs: []
milestone: Foundation
design: none
---

# Hook false refusals queued behind the guard review

**Why.** On 13 Dec 2026 a reviewer subagent started judging every guard change since the owner's last hash record
(the core since 1f5956b, Vikha's uncommitted guard files). A guard commit made while it runs would go into the hash
record unreviewed, so these defects wait for its verdicts and the owner's yes on the hashes
(`.claude/rules/workflow.md` → Guard changes). Look again as soon as the hashes are recorded; if no reviewer verdict
is in the session, run the review again first.

**What.** Each fixed test first, in the core when the check lives there.

1. Vikha `commit_gate`: a `flock` wrapper hides a `cd` before `git commit`.
2. Core `weakened_tests`: `find` with a quoted `-name` mask (or a quoted `-path` such as `'*/node_modules'`) is
   refused as an unreadable value.
3. Core `weakened_tests`: `diff <(grep ..) <(grep ..)` and `bash -c` with a quoted script are refused.
4. Core `weakened_tests`: `test('a', { skip: 1 }, fn)` passes since 1.38.19 (a number after `skip:`/`only:`/`todo:`
   was exempted for test data); exempt a number only outside a test, it, describe or suite call (security review of
   c0f8fd9).
5. Vikha `shell_guard`: the false refusals the VK-50 worker met.
6. Core `own_config`: reading the hash store with `git log` or `stat` is refused as a write.
7. Vikha `git_calls`: the abbreviated `git --edi` slips past the commit-message skip.
8. Core: the read false refusals the earlier reviewer listed; `docs_first` plain reads by an allowlist of characters.
9. Core `own_config`: the five findings of its last security review (case variants of agents-core keys, tar mode,
   a copier behind an unlisted wrapper, relative targets after `cd`/`pushd`, a bare `cd`).
10. Core hooks: the file size caps the owner chose (as in Vikha, with a ratchet) are held for the hook files
    themselves; a hook over its cap is split, and the cap never rises.
11. Core `task_names`: a comma before an indirect question (in Russian, "find out, how the check goes") is read as
    two pieces of work.
12. Core `own_config`: a read-only `git diff HEAD -- .claude/agents-core.toml` or `git show HEAD:<toml> | grep` is
    refused as a change (found by the guard reviewer).
13. Vikha `git_calls`: `x |& cd /a && git commit` is read as running in `/a` (found by the guard reviewer).
14. Vikha `dev_env`: an `export VIKHA_TEAM=...` line is not read, and symlinks are not followed (found by the guard
    reviewer).
15. Core `weakened_tests` gaps older than 1.38.20 (guard reviewer): a test call's options are missed when the name
    holds parentheses two deep or a parenthesis in a string or comment, when the options come from a variable, with
    a quoted, computed or shorthand key (`{ 'skip': 1 }`, `{ skip }`), with a custom runner or a generic
    (`myTest(...)`, `test<T>(...)`), and with bracket access (`test['only'](...)`).
16. Core `no_delete`: a script written by one call and run by a later `bash x.sh` can hide a delete (`r\m`); the
    hook judges each call alone (guard reviewer).
17. Core `weakened_tests`: two read-only commands are refused as "a value it cannot read":
    `git log --all -i -E --grep="conr[ae]d|beauty"` (a bracket class in a quoted grep pattern) and
    `python3 -c "print(open('Docs/Stack.md').read()[:200])"` (a python one-liner that only reads a doc).
18. Core `own_config`: reads of the guard store are refused as writes to a protected file (guard reviewer): `jq` on
    `.claude/approved-weakenings.json`, a `grep` of it redirected into the scratchpad, a `while`/`test` loop over
    hashes (`$?` read as a write), and `git log -- core/hooks` in the same call as `guard_manifest.py check`.
19. Core `weakened_tests`: a `sed -e 's/a/b/'` that writes a scratchpad file and names no test is refused (guard
    reviewer).
20. Core `own_config`: a read-only `grep -rn "own question\|weakening is never folded" ... . ../Agents_Communications/core`
    is refused as a guard-manifest record.
21. Core `own_config`: `git diff HEAD -- .claude/agents-core.toml` and `git show HEAD:.claude/agents-core.toml` are
    refused as a change to it (guard reviewer); both only read.
22. Core `docs_first`: a scratchpad `mkdir` plus `ln -sfn` is refused as writing Claude Code's own configuration,
    since an `ln` of a folder counts as writing every guarded path below it (guard reviewer).
23. Vikha: `scripts/checks/git_guard.py`, `git_state.py`, `pr_review.py`, `weakened_tests.py` and their tests are
    still tracked though the core's twins replaced them: move them out with their tests and `.coveragerc` lines.
24. Core `compact`: the two lines the owner reads are fixed by `owner_lang` in the project's toml; they should follow
    the language of the owner's last message, whatever it is (the owner: answer in the language he writes in).
25. Core evidence and `.claude/agents-core.toml:31`: `test_commands` lists only Vikha's own runners, so a run of the
    core's `tests/run.sh` from this repository is no test run and a quoted core result is refused as unchecked. The
    fix is one more pattern, `"tests/run\\.sh"`. Two guards contradict each other on it: own_config wants the owner's
    yes for any toml edit, and the question check in `.claude/settings.json` refuses that yes as a technical
    question. Done: the question check lets through own_config's permission question, and the line is in, on the
    owner's yes.
26. Core evidence: an answer that says it needs or waits for the owner's yes, answer or decision, without an
    AskUserQuestion call in the same answer, is stopped by a command check (the ledger has the calls). Done in
    core 1.39.0 (fa8ad3a, tests ev114-120); Vikha's Stop prompt point (8) stays as the judge of other wordings.
27. Core docs_first: a heredoc that writes only into the session scratchpad was refused as a write of Claude
    Code's own files (the guard reviewer, 13.12).
28. Core weakened_tests: `git -C <repo> diff fc89f96 83676a0 -- core/tests/expected/oc.txt` was refused as a write
    over test files; `git diff` with a path is a read.
29. Core weakened_tests: `git diff … | grep …` in one command with `bash tests/run.sh | tail -3` was refused; both
    halves are reads or a test run.
30. Core no_delete: `git log -1 --format=%cd` in the project was refused as a command it cannot see (13.12); a
    `%` in a git format option is no variable.
31. Work piles up uncommitted while the stage `guards` is red: the commit gate refuses every commit until the
    owner records the hashes, so one guard change holds all other work. The hash question is asked at once after
    each reviewer verdict, never batched (decided 13.12); core 1.40.0's git_state names the guard stage as the
    reason in the uncommitted-work reminder (gs36-37).
32. Core docs_first: `grep -n ... hooks/git_state.py | head; python3 tests/test_gs.py > <scratchpad>/gs.out; diff ...`
    was refused as an edit of a Claude Code file (13.12); it only reads the hook, the one write goes to the
    scratchpad. Fixed in core 1.40.1-1.40.4: only the writing parts are judged (df107-124).
33. Core docs_first: `patch -p0 < x.diff` or `git apply x.diff` naming no file takes its target from the diff,
    which the check does not read, so a hook or settings file can be patched with no docs read (open before
    1.40.1; found by the guard review of ee39b42). Fix: read the `+++`/`---` paths of a named diff file, and treat
    a diff from stdin or a pipe as touching every guarded path.
34. Core docs_first: `find . -name x.py -exec sed -i ... {} +` or `ls -R | xargs sed -i` started in a folder above
    a guarded one (the project root above `hooks/`) edits a guarded file with no docs read; the in-place check
    covers only the cwd and cd targets themselves (open before 1.40.1; found by the security review of d3bd723).
    Fix: when find, xargs or a glob runs an in-place editor, count every guarded path below its root folders.
35. Core no_delete: `cd <core> && git status --short . | head -3; bash tests/run.sh | tail -3` was refused as a
    command it cannot see (13.12); it only reads git status and runs the suite. The same line without the
    `git status` part passes. Fix: a `git status` read after a cd into a plain folder is a read.
36. Core docs_first false refusals added in 1.40.1-1.40.12 (guard reviewer on 2c82c84): inside `core/hooks` any
    `$ * ? [ \` makes every guarded name count as written (`grep -n x *.py`, `ls $HOME`, `[ -f x.py ]`); IN_PLACE_RE
    matches across the whole command, so a bare word `ed`, `vi`, `revert`, or sed's and grep's `-i` in different
    parts refuse (`echo vi`, `grep -rn ed .`, `sed -n 1,20p x.py | grep -i open`); at the root a glob or an editor
    word in a part with a guarded path refuses (`grep -n foo core/hooks/*.py`, `ls migrations/*.sql`,
    `grep -c ed core/hooks/x.py`). Fix: match editors per part and only as the program word; treat an expansion as a
    write only in a part whose program is not a known plain read.
37. Core docs_first holes open since before 83676a0 (same reviewer): a path spelled by brace, glob, `//` or `/./`
    in a write part alone (`sed -i s/a/b/ {hooks,zz}/x.py`, `cat a > hooks//x.py`, `echo {} > .claude/./settings.json`);
    `find hooks -name x.py -exec sed -i ... {} +`; writers missing from WRITE (`sort -o`, `curl -o`, `rsync`,
    `tar -x`, `unzip -o`); git writing with no guarded path named (`git -C hooks checkout x.py`, `git stash pop`,
    `git checkout <branch>`). Fix: normalise each word (normpath, glob and brace expansion) before matching; add the
    writers; treat a git command that rewrites the tree as writing every guarded path in it.
38. The question check (PreToolUse prompt on AskUserQuestion) refused the hash-record question twice (13.12):
    its rule 4 asks to name each kept relaxation with its reason, and its rule 5 then read that named relaxation
    as asking the owner to accept it. A third wording that said the question is only about the record passed.
    Fix: rule 5 says a hash-record question that names a relaxation already kept, with its reason, is rule 4's
    case, not rule 5's; a test row with the refused wording.

**State.** Core 1.40.14 recorded on the owner's yes (13.12): the guard reviewer found no weakening on
83676a0..211d8f8 (git_state, docs_first, plugin.json); the bypasses found on the way were closed in 1.40.3-1.40.14
(df114-174). The points above are open.

**Done when.** Every point has a test row that failed before and passes after, the core suite and
`scripts/checks/tests` are green, and the owner has recorded the new guard hashes.
