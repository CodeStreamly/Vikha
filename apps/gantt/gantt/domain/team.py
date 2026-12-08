"""The team: config.toml (TEAM_FILE) is the one list of people, norms and aliases.

The chart reads the file, never writes it. What it takes:

| config.toml | The chart |
| --- | --- |
| `[[person]]` `jira` | the person's id (their Jira accountId, the same id Jira puts on assignees and changes) |
| `name`, `aliases` | the name shown, and the names an event title in the time off calendar may use |
| `email` | their work Google account: a time off event whose title names nobody belongs to whoever created it |
| `week_hours` (40 by default) | the weekly norm of the People view |
| `away` | extra days off, next to the calendar's |
| `timezone` | the day «today» is counted in |
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from typing import Required, TypedDict

from vikhacommon.timeoff import day_range


class TomlPerson(TypedDict, total=False):
    """A `[[person]]` of config.toml, as far as the chart reads it."""

    name: Required[str]
    jira: Required[str]
    week_hours: int
    aliases: list[str]
    email: str
    away: list[str]


class TeamToml(TypedDict, total=False):
    """config.toml, as far as the chart reads it."""

    timezone: str
    not_checked: list[str]
    person: list[TomlPerson]


@dataclass(frozen=True)
class Member:
    id: str  # Jira accountId
    name: str
    week_hours: int = 40
    aliases: tuple[str, ...] = ()
    email: str = ""  # work Google account, lower case
    away: tuple[tuple[date, date], ...] = ()

    def names(self) -> tuple[str, ...]:
        return (self.name, *self.aliases)


@dataclass(frozen=True)
class Team:
    timezone: str
    members: tuple[Member, ...] = field(default_factory=tuple)

    def by_id(self) -> dict[str, Member]:
        return {m.id: m for m in self.members}


def team_from(raw: TeamToml) -> Team:
    """The people of config.toml, already validated. Raises ValueError naming the person when a date is wrong."""
    members = tuple(
        Member(
            id=p["jira"],
            name=p["name"],
            week_hours=p.get("week_hours", 40),
            aliases=tuple(p.get("aliases", [])),
            email=p.get("email", "").lower(),
            away=tuple(day_range(p["name"], a) for a in p.get("away", [])),
        )
        for p in raw.get("person", [])
    )
    return Team(timezone=raw.get("timezone", "Europe/Kyiv"), members=members)
