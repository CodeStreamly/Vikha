# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Which database a command reaches: the local development one, or any other, which counts as production.

The local development database is the Postgres of `supabase start` in `apps/gantt` (`supabase/config.jsonc`): host
`127.0.0.1`, `localhost` or `::1`, port 63222 (63223 is its Studio). A PostgreSQL client (`psql`, `pg_restore`,
`createdb`...) reaches it only when every host it names is one of those and every port it names is one of those:
`-h`/`--host`, `-p`/`--port`, a `postgres://` URL, a `host=... port=...` connection string, `PGHOST=`/`PGPORT=`
before the program. No host at all is the default socket and port 5432, another server; a `$VARIABLE` the guard
cannot see through, a URL that does not parse, a second host in a URL's query: unknown. Both count as production
(the guard fails closed). `docker exec <supabase_db_...> psql` with no host runs inside the local stack's container.
A client run on another machine (`ssh host psql`, `kubectl exec`, `oc exec`) is unknown: there `127.0.0.1` is that
machine.

The Supabase CLI (3.x) works on the local stack unless the command names a hosted target: `--remote` (alone, or
`=<ref|branch|url>`), and the older `--linked`, `--project-ref`, `--db-url`. A `--remote=` or `--db-url` URL that
points at the local database stays local; `supabase branches ...` is always hosted.
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import PurePosixPath
from urllib.parse import parse_qsl, urlsplit

from parsing import firsts

LOCAL_HOSTS = frozenset({"127.0.0.1", "localhost", "::1"})
LOCAL_PORTS = frozenset({"63222", "63223"})
DEFAULT_PORT = "5432"
LOCAL_CONTAINER = "supabase_db_"
REMOTE_RUNNERS = frozenset({"ssh", "mosh", "rsh", "kubectl", "oc", "vagrant", "fly", "flyctl"})  # another machine
REMOTE_DOCKER = frozenset({"-H", "--host", "--context", "-c"})  # docker's own options that reach another engine
REMOTE_ENGINE = frozenset({"DOCKER_HOST", "DOCKER_CONTEXT", "CONTAINER_HOST"})
OPTIONS = {"-h": "host", "--host": "host", "-p": "port", "--port": "port", "-d": "dbname", "--dbname": "dbname"}
OPTIONS |= {"--maintenance-db": "dbname"}  # dropdb, createdb: the database they connect to may be a URL elsewhere
# psql's `-v NAME=value` sets a psql variable, not a connection: its value is skipped, never read as a target. Only
# psql's: to pg_restore, pg_dump and the others `-v` is `--verbose`, which takes no value.
PSQL_OPTIONS = OPTIONS | {"-v": "variable", "--set": "variable", "--variable": "variable"}
URL_PREFIXES = ("postgres://", "postgresql://")
HOSTED_FLAGS = frozenset({"--remote", "--linked", "--project-ref"})
PORT = re.compile(r":([^:\]]*)$")  # the text after the last colon of `host:port`, not inside `[::1]`
# The only libpq settings read; any other (hostaddr, service, options...) may move the connection: unknown.
KNOWN_KEYS = frozenset({"host", "port", "dbname", "user", "password", "sslmode", "application_name", "connect_timeout"})
PAIR = re.compile(r"^([a-z_]+)=[^\s'\"\\=]*$")  # one `key=value` with no quote, escape or space trick
HARMLESS_ENV = frozenset({"PGUSER", "PGPASSWORD", "PGAPPNAME"})  # every other PG* variable may move it: unknown


@dataclass
class Reach:
    """Every host and port a command names, and whether something it names cannot be read."""

    hosts: list[str] = field(default_factory=list)
    ports: list[str] = field(default_factory=list)
    unknown: bool = False

    def is_local(self) -> bool:
        """Does the command reach the local development database and nothing else?"""
        return (
            not self.unknown
            and bool(self.hosts)
            and bool(self.ports)
            and set(self.hosts) <= LOCAL_HOSTS
            and set(self.ports) <= LOCAL_PORTS
        )

    def take_url(self, url: str) -> None:
        """Add the host and port of a `postgres://` URL."""
        parts = urlsplit(url)
        address = parts.netloc.rpartition("@")[2]
        found = firsts(PORT, address)
        port = found[0] if found else DEFAULT_PORT
        keys = {key for key, _ in parse_qsl(parts.query, keep_blank_values=True)}
        doubtful = not port.isdigit() or "," in address or not keys <= KNOWN_KEYS - {"host", "port"}
        self.unknown = self.unknown or doubtful
        self.hosts.append(parts.hostname or "")
        self.ports.append(port)

    def take_conninfo(self, conninfo: str) -> None:
        """Add the host and port of a `host=... port=...` connection string."""
        words = conninfo.split()
        keys = [key for word in words for key in firsts(PAIR, word)]
        pairs = {key: value for key, _, value in (word.partition("=") for word in words)}
        self.unknown = self.unknown or len(keys) != len(words) or not set(keys) <= KNOWN_KEYS
        self.hosts.append(pairs.get("host", ""))
        self.ports.append(pairs.get("port", DEFAULT_PORT))

    def take(self, key: str, value: str) -> None:
        """Add one option's value: a host, a port, or a database name that may be a URL or a connection string."""
        if key == "variable":
            return
        if value.startswith(URL_PREFIXES):
            self.take_url(value)
        elif "=" in value:
            self.take_conninfo(value)
        elif key in {"host", "port"}:
            (self.hosts if key == "host" else self.ports).append(value)


def environment(before: list[str], reach: Reach) -> None:
    """Add `PGHOST=`/`PGPORT=` set before the program, and the local container a `docker exec` runs it in."""
    for word in before:
        name, _, value = word.partition("=")
        if name in {"PGHOST", "PGPORT"}:
            reach.take(name.removeprefix("PG").lower(), value)
        elif name.startswith("PG") and name not in HARMLESS_ENV:
            reach.unknown = True
    elsewhere = any(word.partition("=")[0] in REMOTE_DOCKER | REMOTE_ENGINE for word in before)
    if elsewhere or any(PurePosixPath(word).name in REMOTE_RUNNERS for word in before):
        reach.unknown = True
    in_local_stack = "exec" in before and any(word.startswith(LOCAL_CONTAINER) for word in before)
    if not elsewhere and in_local_stack and not reach.hosts:
        reach.hosts.append("localhost")
        reach.ports.append(next(iter(sorted(LOCAL_PORTS))))


def moved_elsewhere(lines: list[list[str]], environ: Mapping[str, str]) -> bool:
    """Is a libpq setting that may move a connection (`PGHOSTADDR`, `PGSERVICE`...) set in the environment the hook
    runs in, or anywhere on the line (`export PGSERVICE=prod; psql ...`)? `PGHOST`/`PGPORT` are read per command."""
    named = [word.partition("=")[0] for words in lines for word in words if "=" in word]
    return any(name.startswith("PG") and name not in HARMLESS_ENV | {"PGHOST", "PGPORT"} for name in [*named, *environ])


def hides_a_target(word: str, options: dict[str, str]) -> bool:
    """Could getopt read a connection option in this word that the reader does not: an abbreviated long option
    (`--hos db`, getopt_long takes any unique prefix) or a cluster of short ones (`-wh db` is `-w -h db`)? A cluster
    that starts with a letter taking a value (`-Upostgres`) is that value, not more options."""
    name = word.partition("=")[0]
    if name.startswith("--"):
        return name not in options and len(name) > 2 and any(known.startswith(name) for known in options)
    valued = "UcfvoLTPFR" if options is PSQL_OPTIONS else "U"
    return word.startswith("-") and len(word) > 2 and word[1] not in valued and bool(set(word[2:]) & set("hpd"))


def take_word(reach: Reach, word: str, options: dict[str, str]) -> str:
    """Add what one client argument names; the option whose value is the next word, else empty."""
    name, equals, value = word.partition("=")
    if word in options:
        return options[word]
    if word[:2] not in options and hides_a_target(word, options):
        reach.unknown = True
    elif word.startswith("--") and equals and name in options:
        reach.take(options[name], value)
    elif len(word) > 2 and word[:2] in options and not word.startswith("--"):  # `-h127.0.0.1`, `-p63222`
        reach.take(options[word[:2]], word[2:])
    elif word.startswith(URL_PREFIXES) or (equals and not word.startswith("-")):
        reach.take("dbname", word)
    return ""


def client_reach(before: list[str], args: list[str], program: str) -> Reach:
    """Where a PostgreSQL program goes, from the words before it and its own arguments (SQL text left out)."""
    reach = Reach(unknown=any("$" in word for word in args))
    environment(before, reach)
    options = PSQL_OPTIONS if program == "psql" else OPTIONS
    pending = ""
    for word in args:
        if pending:
            reach.take(pending, word)
            pending = ""
        else:
            pending = take_word(reach, word, options)
    if not reach.hosts:
        reach.hosts.append("")  # the default socket
    if not reach.ports:
        reach.ports.append(DEFAULT_PORT)
    return reach


def names_hosted(args: list[str]) -> bool:
    """Does a Supabase CLI command name a hosted target (a URL to the local database does not count)?"""
    for index, word in enumerate(args):
        name, equals, value = word.partition("=")
        if name == "--db-url" and not equals:
            value = args[index + 1] if index + 1 < len(args) else ""
        if name == "--db-url" or (name == "--remote" and value.startswith(URL_PREFIXES)):
            reach = Reach()
            reach.take("dbname", value)
            if not reach.is_local():
                return True
        elif name in HOSTED_FLAGS:
            return True
    return False
