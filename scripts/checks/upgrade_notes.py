# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The «Upgrade» section a release's notes open with (#217), made from the upgrade files, never from commit footers.

It is written for the agent or person who upgrades a copy, from whatever version the copy runs: which steps apply
from each range of older versions, the versions a copy must install first (`min_from`, a required stop), then every
breaking release's steps with their exact commands, the checks after it and the way back. Commands run in the
copy's folder; a sql one through the copy's `db` service, a check of it read only (`upgrade_files.py`).

    python scripts/checks/upgrade_notes.py notes <upgrade-manifest.json> <version>   the section, on stdout

Standard library only: the release workflow runs it on the runner's python3.
"""

from __future__ import annotations

import sys
from pathlib import Path

from parsing import Unparsed
from upgrade_files import RELEASE, Runner, Step, Upgrade, read_manifest, release_key

PSQL = "psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres -tAc"
SQL = f"docker compose exec -T db {PSQL}"
READ_ONLY = f"docker compose exec -T -e PGOPTIONS='-c default_transaction_read_only=on' db {PSQL}"
HOLDS = {"sql": "prints `t`", "shell": "exits 0"}
INTRO = (
    "For the agent or person who upgrades a copy to {version}. Read the copy's version in its folder first, never"
    " assume it: `grep '^VIKHA_VERSION=' .env`. Then, by that version:"
)
BY_HAND = (
    "Settings → Updates and `bash upgrade.sh` run each step below only when its check holds on the copy, then its"
    " verify, and the checks after the start. An `upgrade.sh` that prints no `upgrade: plan` line does not read these"
    " steps: stop the app (`docker compose stop gantt`), run each step's check and, where it holds, its do and"
    " verify, in order, then run `bash upgrade.sh`."
)


def command(runs: Runner, text: str, *, reads: bool = False) -> str:
    """The exact command an agent runs in the copy's folder: a shell one as it is, a sql one through psql."""
    if runs == "shell":
        return text
    return f'{READ_ONLY if reads else SQL} "{text}"'


def listed(versions: list[str]) -> str:
    """`1.1.0`, `1.1.0 and 1.3.0`, `1.1.0, 1.2.0 and 1.3.0`."""
    return versions[0] if len(versions) == 1 else f"{', '.join(versions[:-1])} and {versions[-1]}"


def what_to_do(due: list[Upgrade], version: str) -> str:
    """What a copy does when the given releases' steps are ahead of it."""
    stops = [upgrade.version for upgrade in due if upgrade.stop and upgrade.version != version]
    if stops:
        return f"upgrade to {stops[0]} first (`bash upgrade.sh {stops[0]}`): it is a required stop."
    if not due:
        return f"`bash upgrade.sh {version}`; nothing by hand."
    names = listed([upgrade.version for upgrade in due])
    return f"`bash upgrade.sh {version}`, which runs the steps of {names} below that apply."


def ranges(releases: list[Upgrade], version: str) -> list[str]:
    """One line per range of older versions, newest first, with what a copy in it does."""
    lows = [upgrade.version for upgrade in releases if upgrade.version != version]
    if not releases:
        return [f"- **Any older version**: {what_to_do([], version)}"]
    rows = []
    for index, low in reversed(list(enumerate(lows))):
        label = f"{low} or newer" if index == len(lows) - 1 else f"{low} or newer, older than {lows[index + 1]}"
        rows.append(f"- **{label}**: {what_to_do(after(releases, low), version)}")
    bottom = lows[0] if lows else version
    rows.append(f"- **Older than {bottom}**: {what_to_do(releases, version)}")
    oldest = max((u.min_from for u in releases if u.min_from), key=release_key, default=None)
    if oldest is not None:
        first = f"upgrade to {oldest} first (`bash upgrade.sh {oldest}`)"
        rows.append(f"- **Older than {oldest}**: {first}, then to {version}.")
    return rows


def after(releases: list[Upgrade], low: str) -> list[Upgrade]:
    """The releases newer than `low`: their steps are ahead of a copy that runs it."""
    return [upgrade for upgrade in releases if release_key(upgrade.version) > release_key(low)]


def step_lines(number: int, step: Step) -> list[str]:
    """One step, numbered, with its check, do, verify and undo as exact commands."""
    return [
        f"{number}. {step.what} (`{step.id}`)",
        f"   - Check, it applies when this {HOLDS[step.runs]}: `{command(step.runs, step.applies_if, reads=True)}`",
        f"   - Do: `{command(step.runs, step.do)}`",
        f"   - Verify, this {HOLDS[step.runs]}: `{command(step.runs, step.verify, reads=True)}`",
        f"   - Undo: `{command(step.runs, step.undo)}`",
    ]


def replace_lines(upgrade: Upgrade) -> list[str]:
    """What to replace by hand when the copy's upgrade.sh did not; nothing when the release replaces nothing."""
    parts = []
    if upgrade.files:
        parts.append(f"the bundle's {listed([f'`{name}`' for name in upgrade.files])} with the release's")
    if upgrade.updater:
        parts.append(f"the updater's image (`docker compose up -d updater` once `.env` names {upgrade.version})")
    if not parts:
        return []
    return [f"When the copy's `upgrade.sh` did not replace them, replace {' and '.join(parts)}.", ""]


def release_lines(upgrade: Upgrade) -> list[str]:
    """One breaking release's part: its summary, what to replace, the steps, the checks after and the way back."""
    found = [f"### {upgrade.version}", "", upgrade.summary, "", *replace_lines(upgrade)]
    for number, step in enumerate(upgrade.steps, start=1):
        found += step_lines(number, step)
    found += ["", f"Once the copy answers with {upgrade.version}:", ""]
    for check in upgrade.post_checks:
        holds = HOLDS[check.runs]
        found.append(f"- {check.what} (`{check.id}`) This {holds}: `{command(check.runs, check.check, reads=True)}`")
    found += ["", "To go back:", ""]
    found += [f"{number}. {line}" for number, line in enumerate(upgrade.rollback, start=1)]
    return found


def section(releases: list[Upgrade], version: str) -> str:
    """The Upgrade section of the version's notes, from the releases of its manifest."""
    due = [upgrade for upgrade in releases if release_key(upgrade.version) <= release_key(version)]
    found = ["## Upgrade", "", INTRO.format(version=version), "", *ranges(due, version)]
    if due:
        found += ["", BY_HAND]
    for upgrade in due:
        found += ["", *release_lines(upgrade)]
    return "\n".join(found) + "\n"


def main_text(manifest: str, version: str) -> str | Unparsed:
    """The section from a manifest's text, or what is wrong with the manifest."""
    releases = read_manifest(manifest)
    if isinstance(releases, Unparsed):
        return Unparsed(f"the manifest: {releases.reason}")
    return section(releases, version)


def main(argv: list[str]) -> int:
    match argv:
        case ["notes", manifest, version] if RELEASE.match(version):
            text = main_text(Path(manifest).read_text(encoding="utf-8"), version)
            if isinstance(text, Unparsed):
                print(f"upgrade_notes: {text.reason}", file=sys.stderr)
                return 1
            print(text, end="")
            return 0
        case _:
            print(__doc__, file=sys.stderr)
            return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
