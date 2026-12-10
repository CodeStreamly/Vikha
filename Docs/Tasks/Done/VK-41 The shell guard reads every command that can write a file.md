---
id: VK-41
created: 2026-12-10
needs: []
milestone: Foundation
design: none
---

# The shell guard reads every command that can write a file

**Why.** A security review of `scripts/checks/shell_targets.py` and `shell_commands.py` found three ways a shell
command could write a protected file unseen: `eval`, `source`, `.`, `trap`, `watch` and `script` run their words as
shell but are not read as interpreters; `cp`/`mv`/`ln`/`install -t`, `curl -o`, `wget -O`, `tar -C`, `unzip -d` and
git's global options (`-C`, `-c`, `--git-dir`, `--work-tree`) put the target where the guard does not look; a line
that fails to tokenize falls back to a plain split.

**What.** Re-read the words of shell-running commands as shell; read those output options; strip git's global
options before the subcommand; fail closed when a line does not tokenize and names a protected path. A trap test for
each in `scripts/checks/tests/test_traps.py`.

**Done when.** Each of the commands above, aimed at `.claude/settings.json`, is refused by the hook and by its trap
test.
