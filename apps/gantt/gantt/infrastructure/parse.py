"""The boundary: every byte from Jira, Confluence and the files on disk is validated here against the shapes of
gantt.domain.types (pydantic, strict). What does not match fails here, loudly, instead of reaching the domain as
an untyped value. Keys the chart does not read are dropped."""

from __future__ import annotations

from pydantic import TypeAdapter

from gantt.domain.team import TeamToml
from gantt.domain.types import RawChangelogPage, RawItem, RawPaymentsDoc, RawSearchPage, Settings
from vikhacommon.jira import RawWorklogPage

ITEM = TypeAdapter(RawItem)
WORKLOG_PAGE = TypeAdapter(RawWorklogPage)
SEARCH_PAGE = TypeAdapter(RawSearchPage)
CHANGELOG_PAGE = TypeAdapter(RawChangelogPage)
PAYMENTS = TypeAdapter(RawPaymentsDoc)
TEAM = TypeAdapter(TeamToml)
SETTINGS = TypeAdapter(Settings)
SETTINGS_BYTES = 16 * 1024  # the document as JSON; the design system's is a few hundred bytes a project
STATE = TypeAdapter(dict[str, str | int | dict[str, str]])


def item(data: str | bytes) -> RawItem:
    return ITEM.validate_json(data, strict=True)


def item_json(raw: RawItem) -> bytes:
    return ITEM.dump_json(raw)


def settings(data: object) -> Settings:
    """A settings document from the database."""
    return _small(SETTINGS.validate_python(data, strict=True))


def settings_json(data: bytes) -> Settings:
    """The same, as the page sends it."""
    return _small(SETTINGS.validate_json(data, strict=True))


def _small(value: Settings) -> Settings:
    if len(SETTINGS.dump_json(value)) > SETTINGS_BYTES:
        msg = "settings too large"
        raise ValueError(msg)
    return value
