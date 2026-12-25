# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What the tests of the release command share: the pull requests, checks and workflow runs `gh` answers with, and a
`gh` that answers them as scripted."""

from __future__ import annotations

import json
import subprocess

import pytest
import release_merge
from tasks_board import Runner

BRANCH = "release-please--branches--main"
NUMBERS = "chore: the README shows how light the release is"  # the subject of the commit the measure makes
BEFORE = "0a1b2c3d4e5f60718293a4b5c6d7e8f901234567"  # the commit under the release's head
HEAD = "1f3c9a7e5b2d4c6a8e0f1a2b3c4d5e6f7a8b9c0d"
MEASURED = "2b4d6f8a0c1e3a5b7d9f1a3c5e7b9d0f2a4c6e8b"  # the head once the measure has committed its numbers
REMADE = "5e8d7c6b5a4f3e2d1c0b9a8f7e6d5c4b3a2f1e0d"  # the head once release-please has made the branch again
MERGED = "9e8d7c6b5a4f3e2d1c0b9a8f7e6d5c4b3a2f1e0d"
PLAIN = "* a fix ([abc1234](https://example.invalid/c/abc1234))"
CLOSING = "* a fix, closes [#51](https://example.invalid/i/51)"


def commit(oid: str, subject: str = "chore: release main") -> dict[str, object]:
    """One commit of a pull request as `gh pr list --json commits` gives it."""
    return {"oid": oid, "messageHeadline": subject}


def pull(**changes: object) -> dict[str, object]:
    """One open pull request as `gh pr list --json` gives it: release-please's, this release's numbers measured onto
    it, unless a field says otherwise."""
    return {
        "number": 103,
        "headRefName": BRANCH,
        "headRefOid": HEAD,
        "author": {"login": "app/github-actions"},
        "labels": [{"name": "autorelease: pending"}],
        "body": PLAIN,
        "commits": [commit(BEFORE), commit(HEAD, NUMBERS)],
        **changes,
    }


def unmeasured(head: str = HEAD) -> dict[str, object]:
    """The release's pull request as release-please makes it: its own commit only, no numbers on it."""
    return pull(headRefOid=head, commits=[commit(head)])


def measured(**changes: object) -> dict[str, object]:
    """The release's pull request once the measure of `HEAD` has committed its numbers on top of it."""
    return pull(**{"headRefOid": MEASURED, "commits": [commit(HEAD), commit(MEASURED, NUMBERS)], **changes})


def link(number: int) -> str:
    """The page of a workflow's run."""
    return f"https://example.invalid/actions/runs/{number}"


def check(bucket: str, run: int, name: str = "messages") -> dict[str, object]:
    """One required check as `gh pr checks --json` gives it, linked to the workflow run that reported it."""
    return {"name": name, "bucket": bucket, "link": f"{link(run)}/job/1"}


def workflow_run(number: int, head: str, conclusion: str = "success", **changes: object) -> dict[str, object]:
    """One run of a workflow on that commit as `gh run list --json` gives it, ended unless it has no conclusion; a run
    of a higher number started later."""
    return {
        "databaseId": number,
        "headSha": head,
        "status": "completed" if conclusion else "in_progress",
        "conclusion": conclusion,
        "url": link(number),
        "startedAt": started(number),
        **changes,
    }


def started(minute: int) -> str:
    """The moment a run started, so many minutes into the day of these tests."""
    return f"2026-12-25T{minute // 60:02}:{minute % 60:02}:00Z"


GREEN = [check("pass", 1)]
GREEN_AGAIN = [check("pass", 2)]
MEASURE = [workflow_run(9, HEAD)]  # the newest run of the measure, green: the numbers on the pull request count
RUN_GREEN = [workflow_run(77, MERGED)]  # the release's own workflow on the merge commit
STATE = ["pr", "view", "103", "--json", "state"]  # what is asked after a merge call that failed
NONE_LISTED = "no required checks reported on the 'release-please--branches--main' branch"

type Listed = list[dict[str, object]]
type Read = Listed | str
"""One read of a list: what `gh` gives, or the words it fails with."""


def answered(args: list[str], reads: list[Read]) -> subprocess.CompletedProcess[str]:
    """gh's answer from the next scripted read, the last one repeating: its list, or the words it fails with."""
    read = reads.pop(0) if len(reads) > 1 else reads[0]
    if isinstance(read, str):
        return subprocess.CompletedProcess(args, 1, "", read)
    return subprocess.CompletedProcess(args, 0, json.dumps(read), "")


class FakeGh:
    """`gh` that lists the given pull requests, reads the checks and the measure's runs as scripted (the last read
    repeats) and records every call, each wait between two reads among them. The release's branch is at the head of the
    pull request just listed, unless `heads` scripts its reads: commits, or the words a read fails with. `state` is the
    JSON it gives of the pull request after a merge call that failed, or the words that read fails with; `then` is what
    it lists as open after a merge call. From the first
    look at the release's own workflow on, the calls go to `after`; its runs are read as `runs` says, and `tidied`
    counts the clean-ups."""

    def __init__(self, listed: Read, *checks: Read, refuse: str = "") -> None:
        self.listed = listed
        self.then: Read = []
        self.checks = list(checks) or [GREEN]
        self.refuse = refuse
        self.heads: list[str] = []
        self.calls: list[list[str]] = []
        self.measures: list[Read] = [MEASURE]
        self.runs: list[Read] = [RUN_GREEN]
        self.merge_commit = f'{{"mergeCommit":{{"oid":"{MERGED}"}}}}'
        self.refuse_view = ""
        self.state = '{"state":"OPEN"}'
        self.after: list[list[str]] = []
        self.tidied = 0
        self.tidy_code = 0

    def __call__(self, args: list[str]) -> subprocess.CompletedProcess[str]:
        if args != STATE and (args[:2] == ["pr", "view"] or args[:4] == ["run", "list", "--workflow", "release"]):
            return self.looked_after(args)
        self.calls.append(args)
        if args[:2] == ["pr", "list"]:
            is_merged = any(call[:2] == ["pr", "merge"] for call in self.calls)
            return answered(args, [self.then if is_merged else self.listed])
        if args[:4] == ["run", "list", "--workflow", "footprint.yml"]:
            return answered(args, self.measures)
        if args[:2] == ["pr", "checks"]:
            return answered(args, self.checks)
        if args[0] == "api":
            return self.branch(args)
        out, err = "", self.refuse
        if args == STATE:
            out, err = (self.state, "") if self.state.startswith("{") else ("", self.state)
        return subprocess.CompletedProcess(args, 1 if err else 0, out, err)

    def branch(self, args: list[str]) -> subprocess.CompletedProcess[str]:
        """The commit the release's branch is at; a read that fails has GitHub's answer on stdout, as `gh api` does."""
        assert args[1:] == [f"repos/{{owner}}/{{repo}}/git/ref/heads/{BRANCH}", "--jq", ".object.sha"]
        shown = self.listed[0]["headRefOid"] if isinstance(self.listed, list) else ""
        head = (self.heads.pop(0) if len(self.heads) > 1 else self.heads[0]) if self.heads else shown
        if head and len(str(head)) != len(HEAD):
            return subprocess.CompletedProcess(args, 1, '{"message":"Not Found"}\n', str(head))
        return subprocess.CompletedProcess(args, 0, f"{head}\n", "")

    def looked_after(self, args: list[str]) -> subprocess.CompletedProcess[str]:
        """The merged pull request, or the next read of the release's own workflow."""
        self.after.append(args)
        if args[0] == "pr":
            return subprocess.CompletedProcess(args, 1 if self.refuse_view else 0, self.merge_commit, self.refuse_view)
        return answered(args, self.runs)

    def wait(self, seconds: float) -> None:
        (self.after or self.calls).append(["wait", str(seconds)])

    def tidy(self, gh: Runner) -> int:
        assert gh is self
        self.tidied += 1
        return self.tidy_code

    def release(self) -> int:
        """The release command's exit code with this `gh`."""
        return release_merge.release(self, self.wait, self.tidy)

    def steps(self) -> list[str]:
        """What was done after the pull request was found and its measure read, in order: `checks`, `edit`, `wait`,
        `merge`."""
        done = [call for call in self.calls[1:] if call[:2] != ["run", "list"] and call[0] != "api"]
        return [call[0] if call[0] == "wait" else call[1] for call in done]


class MeasuringGh(FakeGh):
    """`gh` whose release branch is measured: the reads of the pull requests and of the measure's runs are scripted in
    order (the last one repeats), a pull request has the fields asked for only, and the checks are green. The release
    has a merge commit once the command merged it, or when it was `merged_elsewhere`."""

    def __init__(self, pulls: list[Listed], measures: list[Read], refuse_start: str = "") -> None:
        super().__init__([])
        self.pulls = pulls
        self.measures = measures
        self.refuse_start = refuse_start
        self.merged_elsewhere = False

    def __call__(self, args: list[str]) -> subprocess.CompletedProcess[str]:
        if args[:2] == ["pr", "list"]:
            listed = self.pulls.pop(0) if len(self.pulls) > 1 else self.pulls[0]
            self.listed = [{name: each[name] for name in args[-1].split(",")} for each in listed]
        done = super().__call__(args)
        if args[:2] == ["workflow", "run"]:
            return subprocess.CompletedProcess(args, 1 if self.refuse_start else 0, "", self.refuse_start)
        return done

    def looked_after(self, args: list[str]) -> subprocess.CompletedProcess[str]:
        if args[0] == "pr" and not self.merged_elsewhere and "pr merge" not in self.did():
            self.merge_commit, named = '{"mergeCommit":null}', self.merge_commit
            answer = super().looked_after(args)
            self.merge_commit = named
            return answer
        return super().looked_after(args)

    def did(self) -> list[str]:
        """Every call in order, each by its first two words, a wait by its length, the read of the branch as `head`."""
        return ["head" if call[0] == "api" else " ".join(call[:2]) for call in self.calls]


def refused(gh: MeasuringGh, capsys: pytest.CaptureFixture[str]) -> str:
    """What the release command says on stderr when it exits 1 and has merged nothing."""
    assert gh.release() == 1
    assert "pr merge" not in gh.did()
    return capsys.readouterr().err


def looks(read: Read) -> list[Read]:
    """The same read of the measure's runs at each look before a measure starts."""
    return [read, read, read]
