# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Which Supabase CLI command wipes the local development stack, and which wipes another one (`database_guard.py`).

The local stack is named by its folder: `--workdir` that is this repository's apps/gantt, reached with no link and
whose `supabase/config.jsonc` sets the project `vikha-dev`, read as the CLI reads it (JSONC: comments and trailing
commas allowed), with no `.env*` file the CLI reads there that is a link or sets a `SUPABASE_*` value. A reset
may name it by `--db-url` instead, which `database_targets.py` holds to 127.0.0.1:63222.
"""

from __future__ import annotations

import os
import re
from pathlib import Path

from database_targets import names_hosted
from parsing import firsts, parse_json
from repo import ROOT

LOCAL_STACK = "_vikha-dev"  # the local development stack's Docker volumes: supabase_db_vikha-dev, ...
SUPABASE_KEY = re.compile(  # a line of a .env file setting what may move the stack, after a byte-order mark too
    r"^[\s\ufeff]*(?:export\s+)?[\"']?((?:supabase_|docker_(?:host|context|config)\b)\w*)", re.IGNORECASE | re.MULTILINE
)
WAY_OUT = (
    "the Supabase CLI reads it and may go to another stack, so a value of Vikha's own takes a VIKHA_ name and "
    "supabase/config.jsonc reads it with env(VIKHA_...)"
)


def env_files_moving_it(stack: Path) -> list[str]:
    """What in the env files the CLI reads (`.env`, `.env.local`, `.env.<env>`, `.env.<env>.local`, in the stack's
    folder and its supabase folder) may change where it goes: a file that is a link or not a file, and each
    `SUPABASE_*` value one sets, the project id and `SUPABASE_ENV` (which picks the files) among them."""
    found = sorted(file for folder in (stack, stack / "supabase") for file in folder.glob(".env*"))
    moving: list[str] = []
    for file in found:
        shown = file.relative_to(ROOT).as_posix() if file.is_relative_to(ROOT) else file.name
        if file.is_symlink() or not file.is_file():
            moving.append(f"{shown} is a link or not a file")
        else:
            moving += [f"{shown} sets {name}" for name in firsts(SUPABASE_KEY, file.read_text(errors="replace"))]
    return moving


def env_files_move_it(stack: Path) -> bool:
    """Could the env files the CLI reads change where it goes (`env_files_moving_it`)?"""
    return bool(env_files_moving_it(stack))


def env_hint() -> str:
    """What a refusal adds when the local stack's env files are why it is not named: each file and value, and the way
    out; empty when they are not."""
    moving = env_files_moving_it(ROOT / "apps" / "gantt")
    return f"; {', '.join(moving)}: {WAY_OUT}" if moving else ""


def values(args: list[str], name: str) -> list[str]:
    """Every value of `--name value` and `--name=value` in a command's arguments, in order."""
    found: list[str] = []
    for index, word in enumerate(args):
        key, equals, value = word.partition("=")
        if key == name:
            found.append(value if equals else (args[index + 1] if index + 1 < len(args) else ""))
    return found


def switched_on(args: list[str], name: str) -> bool:
    """Is a boolean flag on, written as the CLI's flag parser takes it: `--name`, `--name=true`, anything but
    `--name=false`?"""
    return any(word == name or (word.startswith(f"{name}=") and word != f"{name}=false") for word in args)


def without_comments(text: str) -> str:
    """JSONC as JSON: each `//` comment and `/* */` comment outside a string dropped (a block comment becomes a
    space, an unclosed one ends the text), strings kept whole with their escapes."""
    out: list[str] = []
    index, quoted = 0, False
    while index < len(text):
        if quoted or text[index] == '"':
            step = 2 if quoted and text[index] == "\\" else 1
            quoted = not quoted if text[index] == '"' else quoted
            out.append(text[index : index + step])
            index += step
        elif text.startswith(("//", "/*"), index):
            end = text.find("\n" if text[index + 1] == "/" else "*/", index + 2)
            out.append("" if text[index + 1] == "/" else " ")
            index = len(text) if end < 0 else end + (0 if text[index + 1] == "/" else 2)
        else:
            out.append(text[index])
            index += 1
    return "".join(out)


def without_trailing_commas(text: str) -> str:
    """JSON with the commas JSONC allows before a `}` or `]` dropped; a comma inside a string stays."""
    out: list[str] = []
    index, quoted = 0, False
    while index < len(text):
        char = text[index]
        if quoted and char == "\\":  # an escape is kept whole, so an escaped quote never closes the string
            out.append(text[index : index + 2])
            index += 2
            continue
        quoted = quoted != (char == '"')
        trailing = not quoted and char == "," and text[index + 1 :].lstrip()[:1] in {"}", "]"}
        out.append("" if trailing else char)
        index += 1
    return "".join(out)


def project_of(config: Path) -> str | None:
    """The `project_id` the stack's config.jsonc sets, read as the CLI reads it: None when the file is missing or no
    JSON once its comments go, when the key is given more than once in any case (the CLI's loader, viper, matches
    keys without case) or through an escape (`\\u`)."""
    text = without_trailing_commas(without_comments(config.read_text(encoding="utf-8"))) if config.is_file() else ""
    document = parse_json(text)
    if "\\u" in text or text.lower().count('"project_id"') != 1 or not isinstance(document, dict):
        return None
    named = document.get("project_id")
    return named if isinstance(named, str) else None


def is_the_stack(workdir: str, cwd: Path | None) -> bool:
    """Is this folder this repository's apps/gantt, by its path, with no link on the way to its Supabase config and
    that config naming the local development project? Only for the first command of a line with no expansion (`cwd`
    known): before it nothing has moved the shell or changed the files. A `..` never counts: the system takes it after
    a link, a reader before."""
    path = Path(workdir)
    if ".." in path.parts or cwd is None:
        return False
    stack = ROOT / "apps" / "gantt"
    config = stack / "supabase" / "config.jsonc"
    on_the_way = [ROOT / "apps", stack, config.parent, config]  # a link there may be swapped after the check
    if any(part.is_symlink() for part in on_the_way) or (config.parent / "config.toml").exists():
        return False
    if env_files_move_it(stack):
        return False
    return Path(os.path.normpath(cwd / path)) == stack and project_of(config) == LOCAL_STACK.removeprefix("_")


def names_the_stack(args: list[str], cwd: Path | None, *, by_url: bool) -> bool:
    """Does a Supabase CLI command name the local development stack and it alone? Its folder (`--workdir`, this
    repository's apps/gantt, a relative one read from `cwd`) or, when `by_url` (a reset, which goes where `--db-url`
    says), the database itself; never `--all`, never another project's id, never a flag given twice (the CLI takes
    the last, a reader may take the first). The folder a bare command runs in is not seen, so it names nothing."""
    workdirs, projects = values(args, "--workdir"), values(args, "--project-id")
    if len(workdirs) > 1 or len(projects) > 1 or switched_on(args, "--all"):
        return False
    named = any(is_the_stack(workdir, cwd) for workdir in workdirs)
    named = named or (by_url and bool(values(args, "--db-url")))  # names_hosted refuses any URL elsewhere
    return named and projects in ([], [LOCAL_STACK.removeprefix("_")])


def supabase_wipes(args: list[str], cwd: Path | None) -> bool | None:
    """Does a Supabase CLI command wipe a database other than the local development one; None when it wipes none.
    The command is found wherever it stands among the words: global flags may come before and inside it (`supabase
    --debug db reset`, `supabase db --debug reset`)."""
    if "db" in args and "reset" in args[args.index("db") :]:  # flags may stand between them too
        return names_hosted(args) or not names_the_stack(args, cwd, by_url=True)
    if "stop" in args and switched_on(args, "--no-backup"):
        return not names_the_stack(args, cwd, by_url=False)
    return None
