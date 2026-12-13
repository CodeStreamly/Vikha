"""A file the owner names by its absolute path in his own prompt is read whole before the answer goes out.

The paths come from the owner's last typed prompt only (a `user` row whose `origin.kind` is `human`, outside a side
chain, not a peer message or a task notification), outside the text he pasted (`<pasted_content>`); a path in single
or double quotes may hold spaces. Each one that
is a text file on disk must be covered, every line of it, by the Read calls made since that prompt (`file_path`,
`offset` from line 1, `limit` 2000 when not given). grep, `sed -n`, `head` or `cat` through the shell never count: a
part read that way is a part guessed. A missing path, a folder or a binary file is skipped.

@refactor No hook runs this check: the shared core agents-core holds it. The owner removes the file by hand (a
guard file is refused to agents).
"""

from __future__ import annotations

import re
from pathlib import Path

from parsing import Json, group
from this_answer import NOT_A_TURN, blocks, rows, text_of

DEFAULT_LIMIT = 2000
LINE = re.compile(r"(?::\d+){1,2}$")  # file.py:12 or file.py:12:5 names the file
PASTED = re.compile(r"<pasted_content\b[^>]*>.*?</pasted_content\b[^>]*>", re.DOTALL)
NAMED = re.compile(r"'(/[^'\n]+)'|\"(/[^\"\n]+)\"|(?<![\w./~])(/[^\s'\"<>`]+)")


def owner_prompt(row: dict[str, Json]) -> str | None:
    """The text the owner typed in this row, or None when the row is not his prompt."""
    origin, message = row.get("origin"), row.get("message")
    human = isinstance(origin, dict) and origin.get("kind") == "human" and row.get("isSidechain") is not True
    results = any(block.get("type") == "tool_result" for block in blocks(row))
    text = text_of(message.get("content")) if isinstance(message, dict) else ""
    if row.get("type") != "user" or not human or results or any(mark in text for mark in NOT_A_TURN):
        return None
    return text


def named(prompt: str) -> list[Path]:
    """The text files the prompt names by absolute path, outside text the owner pasted (a terminal's output shown as
    an example names files he did not ask to have read)."""
    own = PASTED.sub("", prompt)
    raws: list[str] = [group(found, 1) or group(found, 2) or group(found, 3) for found in NAMED.finditer(own)]
    paths = [Path(LINE.sub("", raw.rstrip(".,;:!?)\u00bb"))) for raw in raws]
    unique: list[Path] = sorted(set(paths), key=paths.index)
    return [path for path in unique if path.is_file() and b"\0" not in path.read_bytes()[:8192]]


def number(value: Json, default: int) -> int:
    """A Read's offset or limit as a number."""
    return value if isinstance(value, int) and value > 0 else default


def unread(transcript: Path) -> list[str]:
    """One finding per named file whose lines the Read calls since the owner's prompt did not all cover."""
    found = rows(transcript)
    prompts = [(index, text) for index, row in enumerate(found) if (text := owner_prompt(row)) is not None]
    if not prompts:
        return []
    start, prompt = prompts[-1]
    covered: dict[Path, set[int]] = {}
    for row in found[start + 1 :]:
        for block in blocks(row) if row.get("type") == "assistant" else []:
            tool_input = block.get("input")
            read = tool_input.get("file_path") if isinstance(tool_input, dict) else None
            if block.get("name") == "Read" and isinstance(tool_input, dict) and isinstance(read, str):
                first = number(tool_input.get("offset"), 1)
                lines = range(first, first + number(tool_input.get("limit"), DEFAULT_LIMIT))
                covered.setdefault(Path(read).resolve(), set()).update(lines)
    problems = []
    for path in named(prompt):
        total = len(path.read_text(encoding="utf-8", errors="replace").splitlines())
        if not set(range(1, total + 1)) <= covered.get(path.resolve(), set()):
            problems.append(f"the owner named {path} and it was not read whole: read every line with Read first")
    return problems
