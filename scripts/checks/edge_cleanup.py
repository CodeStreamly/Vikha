# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The image registry's clean-up of edge builds no copy needs (`.github/workflows/edge-cleanup.yml`).

    python3 scripts/checks/edge_cleanup.py list|remove <newest> <days> <at most>

`list` names what would go and changes nothing; `remove` deletes it. Which builds go is `edge_builds.py`'s choice:
those past the newest builds and older than the days, at most so many in one run. The log names each tag. A list or a
manifest that cannot be read whole ends the run (exit 1) before anything is deleted; a delete GitHub refuses ends its
build there, and the run with exit 1.

What is read and how (GitHub's REST reference → Packages; the OCI distribution API):

- the package's versions with their tags, a hundred a page, by `gh` with the job's token; `gh` fails when a page does;
- the registry's own tags and the manifests, with the anonymous token anyone gets for a public image, as a copy does;
- a delete is `DELETE .../versions/<id>`: the token needs `packages: write` and the repository the admin role on the
  package, which it has as its publisher. GitHub refuses a public version with more than 5,000 downloads, and asks for
  a second between deletes; a job's token has 1,000 calls an hour, and one build is some fourteen versions.

Standard library only: the workflow runs it on the runner's own python3.
"""

from __future__ import annotations

import re
import subprocess
import sys
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from http.client import HTTPSConnection

from edge_builds import Keep, Refused, Removal, Version, chosen, complete, removals, to_read
from parsing import Json, Unparsed, group, parse_json

HOST = "ghcr.io"
REPOSITORY = "codestreamly/vikha"
VERSIONS = "/orgs/codestreamly/packages/container/vikha/versions"
TOKEN = f"/token?scope=repository:{REPOSITORY}:pull&service={HOST}"
MANIFESTS = (
    "application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, "
    "application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json"
)
NEXT = re.compile(r'<([^>]+)>\s*;\s*rel="?next"?')
TIMEOUT = 30  # seconds for one read of the registry
LIST_TIMEOUT = 600  # seconds for a call of gh, which reads every page of the list in one
PAUSE = 1.0  # seconds between two deletes


@dataclass(frozen=True)
class Answer:
    """The registry's answer: its status, its body and its `Link` header."""

    status: int
    text: str
    link: str = ""


def document(text: str, what: str) -> Json:
    """The JSON in an answer; `Refused` when it is none."""
    read = parse_json(text)
    if isinstance(read, Unparsed):
        raise Refused(f"{what}: {read.reason}")
    return read


def version_in(row: Json) -> Version:
    """One version as GitHub lists it; `Refused` when any part the choice needs is missing."""
    match row:
        case {
            "id": int(number),
            "name": str(digest),
            "created_at": str(made),
            "metadata": {"container": {"tags": list(tags)}},
        }:
            names = tuple(tag for tag in tags if isinstance(tag, str))
            if len(names) == len(tags):
                return Version(number, digest, names, datetime.fromisoformat(made))
        case _:
            pass
    raise Refused(f"a version reads as none: {row}")


@dataclass
class Registry:
    """The package on GitHub and its registry: `gh` for the versions, a plain read for tags and manifests. Whether
    this run deletes or only lists is told once, here."""

    gh: Callable[[list[str]], subprocess.CompletedProcess[str]]
    get: Callable[[str, str], Answer]
    pause: Callable[[float], None]
    deletes: bool
    _token: str = field(default="", init=False)

    def versions(self) -> list[Version]:
        """Every version of the package, all pages."""
        done = self.gh(["api", "--paginate", "--slurp", f"{VERSIONS}?per_page=100"])
        if done.returncode != 0:
            raise Refused(f"the versions could not be listed: {done.stderr.strip()}")
        pages = document(done.stdout, "the versions")
        if not isinstance(pages, list):
            raise Refused("the answer is not pages of versions")
        found: list[Version] = []
        for page in pages:
            if not isinstance(page, list):
                raise Refused("the answer is not pages of versions")
            found += [version_in(row) for row in page]
        return found

    def tags(self) -> list[str]:
        """Every tag the registry itself names, all pages."""
        found: list[str] = []
        path = f"/v2/{REPOSITORY}/tags/list?n=1000"
        while path:
            answer = self._read(path)
            page = document(answer.text, "the tags")
            tags = page.get("tags") if isinstance(page, dict) else None
            if not isinstance(tags, list):
                raise Refused("the tags do not read")
            found += [str(tag) for tag in tags]
            following = NEXT.search(answer.link)
            path = group(following) if following else ""
        return found

    def children(self, digest: str) -> set[str]:
        """The digests an index holds; none for one platform's image."""
        manifest = document(self._read(f"/v2/{REPOSITORY}/manifests/{digest}").text, f"the manifest of {digest}")
        entries = manifest.get("manifests") if isinstance(manifest, dict) else None
        if isinstance(entries, list):
            held = [entry.get("digest") if isinstance(entry, dict) else None for entry in entries]
            digests = {child for child in held if isinstance(child, str)}
            if None in held or not digests:
                raise Refused(f"the index {digest} has an entry with no digest")
            return digests
        if isinstance(manifest, dict) and "config" in manifest:
            return set()
        raise Refused(f"{digest} is neither an index nor an image")

    def delete(self, version: Version) -> str:
        """Delete one version with every tag on it; why GitHub refused, or nothing."""
        if not self.deletes:
            raise Refused("this run only lists")
        self.pause(PAUSE)
        done = self.gh(["api", "--method", "DELETE", f"{VERSIONS}/{version.id}"])
        return "" if done.returncode == 0 else done.stderr.strip() or f"gh ended with {done.returncode}"

    def _read(self, path: str) -> Answer:
        """A read with the token in hand, or with a fresh one when it ran out (it lasts minutes)."""
        answer = self.get(path, self._token) if self._token else Answer(401, "")
        if answer.status == 401:
            self._token = self._fresh_token()
            answer = self.get(path, self._token)
        if answer.status != 200:
            raise Refused(f"the registry answered HTTP {answer.status} for {path}")
        return answer

    def _fresh_token(self) -> str:
        given = document(self.get(TOKEN, "").text, "the registry's token")
        token = given.get("token") if isinstance(given, dict) else None
        if not isinstance(token, str) or not token:
            raise Refused("the registry gave no token")
        return token


def remove(registry: Registry, gone: Removal) -> bool:
    """Remove one build, or only name it; whether all of it went."""
    for version in gone.versions:
        named = ", ".join(sorted(version.tags))
        if registry.deletes and (why := registry.delete(version)):
            print(
                f"edge build {gone.commit}: stopped at version {version.id} ({named or version.digest}): {why}",
                file=sys.stderr,
            )
            return False
        if named:
            print(f"{'removed' if registry.deletes else 'would remove'} {named}", flush=True)
    print(f"edge build {gone.commit}: {len(gone.versions)} versions {'removed' if registry.deletes else 'would go'}")
    return True


def clean(registry: Registry, keep: Keep, at: datetime) -> int:
    """Remove the edge builds nothing needs, or only name them; 1 when GitHub refused a delete."""
    tags = registry.tags()  # before the list, so a tag pushed meanwhile is never missing from it
    versions = complete(registry.versions(), tags)
    leaving = chosen(versions, keep, at)
    children = {version.digest: registry.children(version.digest) for version in to_read(versions, leaving)}
    plan = removals(versions, children, leaving)
    went = [remove(registry, gone) for gone in plan]
    count = f"{sum(went)} edge build{'' if sum(went) == 1 else 's'} {'removed' if registry.deletes else 'would go'}"
    print(f"{count}; the newest {keep.newest} and every one of the last {keep.days} days stay")
    return 0 if all(went) else 1


def gh(args: list[str]) -> subprocess.CompletedProcess[str]:
    """GitHub's command line, on the job's `GH_TOKEN`."""
    call = ["gh", *args]
    return subprocess.run(call, capture_output=True, check=False, text=True, timeout=LIST_TIMEOUT)  # noqa: S603


def read(path: str, token: str) -> Answer:
    """One read of the registry over HTTPS."""
    connection = HTTPSConnection(HOST, timeout=TIMEOUT)
    headers = {"Accept": MANIFESTS if "/manifests/" in path else "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    try:
        connection.request("GET", path, headers=headers)
        response = connection.getresponse()
        return Answer(response.status, response.read().decode(), response.getheader("Link", ""))
    finally:
        connection.close()


def live(*, deletes: bool) -> Registry:
    return Registry(gh, read, time.sleep, deletes)


def now() -> datetime:
    return datetime.now(UTC)


def main(argv: list[str]) -> int:
    match argv:
        case ["list" | "remove" as word, *numbers] if len(numbers) == 3 and all(n.isdecimal() for n in numbers):
            newest, days, at_most = (int(number) for number in numbers)
            if newest > 0:
                try:
                    return clean(live(deletes=word == "remove"), Keep(newest, days, at_most), now())
                except Refused as error:
                    print(f"edge-cleanup: nothing was removed: {error}", file=sys.stderr)
                    return 1
        case _:
            pass
    print("usage: python3 scripts/checks/edge_cleanup.py list|remove <newest> <days> <at most>", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
