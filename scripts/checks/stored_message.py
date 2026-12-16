# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""When the first plain message of a `git commit` is only text git stores (`git_calls.stored_message`).

The commit gate drops the verbs in such a message. It is one only when all hold: `git` heads its simple command, with
nothing before it (no `NAME=value`) and no global option between it and `commit` (`-c`, `-C`, `--git-dir`); no
option of the call opens the editor or takes another message (EDITS); and nothing else in the whole command may run
it (RUNS_MESSAGE: a second git call, a shell or runner, `.`, an alias or function, `GIT_*`, `EDITOR`, `VISUAL`, a
pipe, an expansion, an escape, a redirect, `chmod`). Anything else leaves its verbs as calls, which can only refuse.

Standard library only, Python 3.10 and up: the hook may run on the system's python3 when .venv is missing.
"""

from __future__ import annotations

import re

# the first `-m` / `--message` after `git commit`: options with nothing quoted, expanded or chained before it
FIRST_MESSAGE = re.compile(r"""[^'"`;&|()\n$\\]*?\s(?:-[A-Za-z]*m|--message)(?:=|\s*)(['"])[^'"`$\\]*\1""")
# what lets a stored message run: a second git, a shell, an alias or function, the editor, a pipe, a file run or made
RUNS_MESSAGE = re.compile(
    r"(?<![\w-])(?:git|sh|bash|zsh|ksh|dash|eval|source|exec|xargs|env|alias|function|chmod)(?![\w-])"
    r"|(?<![^\s;&|(){}])\.(?![^\s;&|()])|\(\s*\)|GIT_|EDITOR|VISUAL|[|$`\\>]"
)
# a short option cluster with `e`, `c`, `C`, `t` or `F`, or any long one that may abbreviate `--edit`,
# `--reuse-message`, `--reedit-message`, `--template`, `--file` or `--cleanup`
EDITS = re.compile(r"\s-(?:[A-Za-z]*[ecCtF]|-[ertfc])")
