# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Heredoc bodies the commit gate reads as text, never as shell: a commit's message and a script for an interpreter."""

from __future__ import annotations

import re

from parsing import group

MESSAGE_HEREDOC = re.compile(
    r"""^\s*(?:(?:cd\s+[\w./~@+-]+|git\s+add(?:\s+[\w./@+:=-]+)*)\s*&&\s*)*git\s+(?:commit|tag)\s(?!(?:[^\n]*\s)?(?:-[A-Za-z]*[ec]|--[er]))"""
    r"""[^'"$`\\#<\n;&|(){}]*"""
    r"""(?:-F\s*-|--file(?:=|\s+)-)\s*<<(-?)[ \t]*(['"])(\w+)\2[ \t]*$"""
)

SCRIPT_HEREDOC = re.compile(  # a quoted heredoc fed to an interpreter that is not a shell, nothing after it
    r"""^\s*(?:cd\s+[\w./~@+-]+\s*&&\s*)*(?:[\w./~-]*/)?(?:python3?(?:\.\d+)?|node|ruby|perl)(?:\s+[\w./@+:=-]+)*"""
    r"""\s*<<(-?)[ \t]*(['"])(\w+)\2[ \t]*$"""
)


def messages_blanked(command: str) -> str:
    """The command with the body of each quoted heredoc that is the stdin message of `git commit` or `git tag`
    (`-F -`, `--file=-`) blanked to spaces where it stands: text git stores, never a call. Only on the command's first
    line, after at most a plain `cd` and `git add` chained with `&&`, with nothing quoted, escaped or expanded and no
    editor option (`-e`, `-c`, or any long option starting `--e` or `--r`, since git takes `--edi` for `--edit`):
    a quote left open above, an alias or function that makes `git` a shell, or another git call before it
    (`git config core.editor sh`) turns the body into calls. The subcommand stands right after `git`: a global option
    (`-c core.hooksPath=…`) may set a hook that runs the message. The body of a quoted heredoc fed to Python, node,
    ruby or perl (`python3 - <<'EOF'`) is blanked the same way: it is a script for that interpreter, not shell. A
    commit or push such a script starts is still held by git's own hooks (`.githooks/pre-commit`, `pre-push`); a body
    fed to a shell, or piped on (`<<'EOF' | sh`), stays read."""
    lines, out, i = command.split("\n"), list[str](), 0
    while i < len(lines):
        first = not "".join(out).strip()
        found = (MESSAGE_HEREDOC.match(lines[i]) or SCRIPT_HEREDOC.match(lines[i])) if first else None
        out.append(lines[i])
        i += 1
        while found and i < len(lines) and (lines[i].lstrip("\t") if group(found, 1) else lines[i]) != group(found, 3):
            out.append(" " * len(lines[i]))
            i += 1
    return "\n".join(out)
