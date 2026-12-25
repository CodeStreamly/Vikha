# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What unfinished work may not carry onto a night branch of the public repository.

A branch `night/<date>/<name>` takes work no quality run checked, so this is the one check between it and the public:
`push_gate.py` asks it for every push to such a branch, and `night_push.py` before it pushes. It refuses

- a rewrite: a night branch is only added to;
- history from before the repository went public (`Docs/Going-public.md`): every commit GitHub does not hold yet must
  be built on one it holds. A commit with no parent passes, since a stash keeps its untracked files in one, but what
  is built on that alone does not;
- in the message, the file names and the added lines of each such commit: a secret by its shape and a secret file
  (`public_ready.py`), an e-mail address that is neither reserved for examples nor on the public main already, and a
  word of the private list, when VIKHA_PRIVATE_WORDS names one that can be read; without it words are not checked.
  Addresses are not read in the designer's drop: its words are the design's own and go to main exactly as they came.

A finding names the commit and the file and never shows what was found. A commit's lines are read whatever a
`.gitattributes` says of them; a file git takes for binary has none. Who a commit names as its author is not judged.
"""

from __future__ import annotations

import os
import re
import subprocess
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

from parsing import firsts
from public_ready import SECRET_FILES, SECRET_SHAPES, patterns, private_words

NIGHT = re.compile(r"refs/heads/night/\d{4}-\d{2}-\d{2}/[a-z0-9]+(?:-[a-z0-9]+)*")
PUBLIC = "refs/remotes/origin/main"
EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904"
ADDRESS = re.compile(r"(?<![\w.%+-])[\w.%+-]+@(?:[\w-]+\.)+[^\W\d_]{2,}")
EXAMPLES = (".example", ".test", ".invalid", ".localhost", "@example.com", "@example.org", "@example.net")
NOBODYS = (*EXAMPLES, "noreply.github.com")  # how an address nobody reads mail at may end
DESIGN_DROP = "apps/gantt/design-system/"
# A credential runs up to the last @ before the address's path. One with a `/` of its own not encoded is left as it is:
# such an address cannot work, and `https://host/a@b`, which carries none, has to stay whole.
CREDENTIAL = re.compile(r"(?<=://)[^/\s]+(?=@)")
STRANGER = "an e-mail address the public main does not hold"
# Attributes are read from the empty tree, so a `-diff` in a `.gitattributes` hides nothing.
DIFF = ("-c", "core.quotePath=false", f"--attr-source={EMPTY_TREE}", "diff", "--diff-filter=d")
# `>` and `<` before the lines, so no line of a file can pass for the `+++ <path>` that opens a file in the patch.
MARKS = ("--output-indicator-new=>", "--output-indicator-old=<")
PATCH = ("-U0", "--no-color", "--no-ext-diff", "--no-textconv", "--no-prefix", *MARKS)


def answer(repo: Path, *args: str) -> str:
    """What git printed, as UTF-8 with anything else replaced; raises when git fails."""
    done = subprocess.run(["git", *args], cwd=repo, capture_output=True, check=True)  # noqa: S603,S607
    return done.stdout.decode("utf-8", "replace")


def masked(text: str) -> str:
    """What git or gh said, as it may be printed: `***` for the credential an address in it carries. git leaves one out
    of some of its errors only."""
    return CREDENTIAL.sub("***", text)


def failure(error: Exception) -> str:
    """What failed, and beside a call of git what git said, on one line."""
    if not isinstance(error, subprocess.CalledProcessError):
        return str(error)
    said: str | bytes | None = error.stderr
    text = said.decode("utf-8", "replace") if isinstance(said, bytes) else said or ""
    return masked(" ".join(f"{error} {text}".split()))


def agrees(repo: Path, *args: str) -> bool:
    """Whether git answers yes; what it cannot answer is a no."""
    done = subprocess.run(["git", *args], cwd=repo, capture_output=True, check=False)  # noqa: S603,S607
    return done.returncode == 0


def is_ancestor(repo: Path, older: str, newer: str) -> bool:
    """Whether `newer` holds everything `older` does; no when git does not know one of them."""
    return agrees(repo, "merge-base", "--is-ancestor", older, newer)


def is_private_list_in_use() -> bool:
    """Whether VIKHA_PRIVATE_WORDS names a file that can be read, so that its words are checked."""
    path = os.environ.get("VIKHA_PRIVATE_WORDS", "")
    return Path(path).is_file() and os.access(path, os.R_OK)


def fresh_commits(repo: Path, sha: str) -> dict[str, list[str]]:
    """Each commit `sha` holds and no branch of the origin does, with its parents; parents come before children."""
    call = ("rev-list", "--topo-order", "--reverse", "--parents", sha, "--not", "--remotes=origin")
    rows = [line.split() for line in answer(repo, *call).splitlines()]
    return {row[0]: row[1:] for row in rows}


def not_built(fresh: dict[str, list[str]]) -> int:
    """How many fresh commits have parents, and none that leads to a commit GitHub holds."""
    built: set[str] = set()
    for commit, parents in fresh.items():
        if any(parent in built or parent not in fresh for parent in parents):
            built.add(commit)
    return sum(1 for commit, parents in fresh.items() if parents and commit not in built)


def added(repo: Path, base: str, commit: str) -> dict[str, str]:
    """Each file the commit adds or changes over `base`: its name, then the lines it adds."""
    names = answer(repo, *DIFF, "--name-only", "-z", base, commit).split("\0")
    lines = {name: [name] for name in names if name}
    path = ""
    for line in answer(repo, *DIFF, *PATCH, base, commit).split("\n"):
        if line.startswith("+++ "):
            path = line.removeprefix("+++ ").rstrip("\t")  # git ends a name that holds a space with a tab
        elif line.startswith(">"):
            lines.setdefault(path, [path]).append(line[1:])
    return {name: "\n".join(held) for name, held in lines.items()}


def places(repo: Path, fresh: dict[str, list[str]]) -> list[tuple[str, str, str]]:
    """What the fresh commits publish: the commit, the place in it (its message or a file) and the text there."""
    found: list[tuple[str, str, str]] = []
    for commit, parents in fresh.items():
        found.append((commit, "message", answer(repo, "show", "-s", "--format=%B", commit)))
        base = parents[0] if parents else EMPTY_TREE
        found += [(commit, name, text) for name, text in added(repo, base, commit).items()]
    return found


def addresses(text: str) -> list[str]:
    """Every e-mail address in the text that somebody may own, in lower case."""
    found = [address.lstrip(".%+-").casefold() for address in firsts(ADDRESS, text)]
    return [address for address in found if not address.startswith("noreply@") and not address.endswith(NOBODYS)]


@dataclass(frozen=True)
class Search:
    """What one push is searched for: shapes, each under a name that may be shown, and addresses."""

    shapes: list[tuple[str, re.Pattern[str]]]
    outside: frozenset[str]

    def counts(self, text: str) -> Counter[str]:
        """How often each thing searched for stands in the text; what is not there is left out."""
        found: Counter[str] = Counter()
        for name, shape in self.shapes:
            found[name] += sum(1 for _ in shape.finditer(text))
        found[STRANGER] = sum(a in self.outside for a in addresses(text))
        return +found

    def findings(self, commit: str, place: str, text: str) -> list[str]:
        """What a place in a commit holds, a line each, showing neither it nor a file name that holds it."""
        where = "a file whose name holds it" if self.counts(place) else place
        found = self.counts(text) + Counter({"a secret file": 1 if SECRET_FILES.search(place) else 0})
        if place.startswith(DESIGN_DROP):
            del found[STRANGER]
        return [f"{commit[:9]} {where}: {what} ({count}x)" for what, count in found.items()]


def search(repo: Path, texts: list[str]) -> Search:
    """What to search these texts for; git is asked once about each address, whether the public main holds it."""
    words = private_words() if is_private_list_in_use() else []
    shapes = [
        (name if name in SECRET_SHAPES else "a word of the private list", p) for name, p in patterns(words).items()
    ]
    named = {address for text in texts for address in addresses(text)}
    held = {address for address in named if agrees(repo, "grep", "-q", "-w", "-F", "-i", "-e", address, PUBLIC)}
    return Search(shapes, frozenset(named - held))


def unfit(repo: Path, sha: str, remote_sha: str) -> list[str]:
    """Why commit `sha` may not become the tip of a night branch whose tip on the remote is `remote_sha` (zeros or
    nothing when the branch is new); empty when it may."""
    if remote_sha.strip("0") and not is_ancestor(repo, remote_sha, sha):
        return ["a night branch is only added to, never rewritten"]
    fresh = fresh_commits(repo, sha)
    unbuilt = not_built(fresh)
    if unbuilt:
        return [f"commits not built on what GitHub holds: {unbuilt} (history from before the repository went public)"]
    published = places(repo, fresh)
    wanted = search(repo, [text for _, _, text in published])
    return [line for commit, place, text in published for line in wanted.findings(commit, place, text)]
