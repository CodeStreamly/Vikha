"""The team's time off calendar through the Google Calendar API (application.ports.TimeOffCalendar).

Why not its secret iCal address: an iCal event carries no creator, so an event whose title names nobody
(«Appointment with doctor») could not be given to a person. The API says who created each event (`creator.email`)
and when a timed event starts and ends, so part of a day counts as hours, not as a whole day.

Access is the PM's own Google account, read only (`calendar.events.readonly`), through the OAuth desktop client of
the workspace's own Google Cloud project (audience Internal: the organisation's accounts only). Where the
organisation forbids service account keys there is no service account. `python -m gantt authorize-calendar` asks for the
consent once and saves the refresh token; the server then reads with it and refreshes the access token itself.

`GET https://www.googleapis.com/calendar/v3/calendars/{id}/events?singleEvents=true` answers
`{"items": [{"status", "summary", "creator": {"email"}, "start": {"date" | "dateTime"}, "end": {...}}],
"nextPageToken"}` (https://developers.google.com/workspace/calendar/api/v3/reference/events/list). An all-day
event's `end.date` is the day after its last day; `dateTime` is RFC 3339 with an offset.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Protocol
from urllib.parse import quote
from zoneinfo import ZoneInfo

import requests
from google.auth.transport.requests import AuthorizedSession
from google.oauth2.credentials import Credentials
from pydantic import BaseModel, Field, TypeAdapter

from vikhacommon.timeoff import TimeOff

SCOPES = ["https://www.googleapis.com/auth/calendar.events.readonly"]
EVENTS = "https://www.googleapis.com/calendar/v3/calendars/{id}/events"
FIELDS = "items(status,summary,creator/email,start,end),nextPageToken"
TIMEOUT = 20  # seconds


class _Time(BaseModel):
    day: date | None = Field(default=None, alias="date")
    at: datetime | None = Field(default=None, alias="dateTime")


class _Creator(BaseModel):
    email: str = ""


class _Event(BaseModel):
    status: str = "confirmed"
    summary: str = ""
    creator: _Creator = _Creator()
    start: _Time
    end: _Time


class _Page(BaseModel):
    items: list[_Event] = []
    nextPageToken: str | None = None  # noqa: N815  (the API's name)


PAGE = TypeAdapter(_Page)


class Getter(Protocol):
    """The part of requests.Session used here (tests give a fake; the server an AuthorizedSession)."""

    def get(self, url: str, *, params: dict[str, str], timeout: float) -> requests.Response: ...


def time_off(event: _Event, tz: ZoneInfo) -> TimeOff | None:
    """One API event as the days it covers, or None when it is cancelled or has neither a date nor a time."""
    if event.status == "cancelled":
        return None
    start, end = event.start, event.end
    hours = None
    if start.at is not None and end.at is not None:  # timed: the local days it touches
        first = start.at.astimezone(tz).date()
        last = (end.at - timedelta(seconds=1)).astimezone(tz).date() if end.at > start.at else first
        if first == last:
            hours = (end.at - start.at).total_seconds() / 3600
    elif start.day is not None and end.day is not None:  # all day: the end date is exclusive
        first, last = start.day, max(start.day, end.day - timedelta(days=1))
    else:
        return None
    return TimeOff(event.summary, first, last, creator=event.creator.email.lower(), hours=hours)


class GoogleCalendar:
    def __init__(self, session: Getter, calendar_id: str, tz: ZoneInfo) -> None:
        self._session, self._url, self._tz = session, EVENTS.format(id=quote(calendar_id, safe="")), tz

    def events(self) -> list[TimeOff]:
        out: list[TimeOff] = []
        token = ""
        while True:
            params = {"singleEvents": "true", "maxResults": "2500", "fields": FIELDS}
            if token:
                params["pageToken"] = token
            response = self._session.get(self._url, params=params, timeout=TIMEOUT)
            response.raise_for_status()
            page = PAGE.validate_json(response.content)
            out += [t for t in (time_off(e, self._tz) for e in page.items) if t is not None]
            if not page.nextPageToken:
                return out
            token = page.nextPageToken


def session_from(token_file: Path) -> AuthorizedSession:
    """A session as the PM, from the token `authorize-calendar` saved. It refreshes the access token on its own;
    a revoked consent fails each read, and the chart says the calendar was not read."""
    return AuthorizedSession(Credentials.from_authorized_user_file(str(token_file), SCOPES))


class Consent(Protocol):
    """What the OAuth flow gives back (google_auth_oauthlib's Credentials)."""

    def to_json(self) -> str: ...


@dataclass(frozen=True)
class OAuthFiles:
    """The OAuth client the consent is asked with, and where the token it gives is saved."""

    client: Path
    token: Path


def authorize(files: OAuthFiles, port: int, run_flow: Callable[[Path, int], Consent] | None = None) -> None:
    """Ask the PM's consent once (in their browser) and save the refresh token next to the client, readable by the
    owner only. `run_flow` is google_auth_oauthlib's local-server flow; tests pass a fake."""
    consent = (run_flow or _local_server_flow)(files.client, port)
    token_file = files.token
    token_file.touch(mode=0o600)
    token_file.chmod(0o600)  # before the secret goes in, whatever the file was
    token_file.write_text(consent.to_json())


def _local_server_flow(client_file: Path, port: int) -> Consent:  # pragma: no cover  (a person in a browser)
    from google_auth_oauthlib.flow import InstalledAppFlow  # noqa: PLC0415  (only this command needs it)

    flow = InstalledAppFlow.from_client_secrets_file(str(client_file), SCOPES)
    # In the container: listen on every interface of the published port; the browser on the Mac comes back to
    # localhost:<port>. No browser here, so the address is printed.
    creds: Consent = flow.run_local_server(
        host="localhost",
        bind_addr="0.0.0.0",  # noqa: S104 - the container publishes the port; see above
        port=port,
        open_browser=False,
        prompt="consent",
        authorization_prompt_message="Open this address in the browser, signed in as your work account:\n{url}",
        success_message="Done: the Gantt can read the time off calendar. You can close this tab.",
    )
    return creds
