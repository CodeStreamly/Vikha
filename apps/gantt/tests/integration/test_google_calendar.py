"""The time off calendar through the Google Calendar API: what is asked, how events become days and hours, who
created them, and the one-time consent (a fake session and a fake flow, never the network or a browser)."""

from datetime import date
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest
import requests

import gantt.main
from gantt.infrastructure.google_calendar import GoogleCalendar, OAuthFiles, authorize, session_from
from vikhacommon.ics import IcsCalendar
from vikhacommon.timeoff import TimeOff
from vikhatest.http import Text, response

KYIV = ZoneInfo("Europe/Kyiv")
CAL = "c_abc@group.calendar.google.com"


class Session:
    def __init__(self, *pages: requests.Response) -> None:
        self.pages, self.asked = list(pages), list[tuple[str, dict[str, str]]]()

    def get(self, url: str, *, params: dict[str, str], timeout: float) -> requests.Response:
        self.asked.append((url, params))
        return self.pages.pop(0)


def event(summary: str, span: tuple[dict[str, str], dict[str, str]], **fields: str) -> dict[str, object]:
    """A calendar event of `span` (start, end); `creator` and `status` may be given."""
    creator, status = fields.get("creator", "Nadia.S@acme.example"), fields.get("status", "confirmed")
    return {"status": status, "summary": summary, "creator": {"email": creator}, "start": span[0], "end": span[1]}


APPOINTMENT = (
    {"dateTime": "2026-12-02T15:00:00+01:00", "timeZone": "Europe/Brussels"},
    {"dateTime": "2026-12-02T20:00:00+01:00"},
)


def test_events_over_every_page_with_creator_and_hours() -> None:
    session = Session(
        response(
            {
                "items": [event("Day off — Lucas", ({"date": "2026-12-02"}, {"date": "2026-12-04"}))],
                "nextPageToken": "p2",
            }
        ),
        response(
            {
                "items": [
                    event("Appointment with doctor ", APPOINTMENT),
                    event("Moved", ({"date": "2026-12-09"}, {"date": "2026-12-10"}), status="cancelled"),
                ]
            }
        ),
    )
    assert GoogleCalendar(session, CAL, KYIV).events() == [
        TimeOff("Day off — Lucas", date(2026, 12, 2), date(2026, 12, 3), creator="nadia.s@acme.example"),
        TimeOff(
            "Appointment with doctor ", date(2026, 12, 2), date(2026, 12, 2), creator="nadia.s@acme.example", hours=5.0
        ),
    ]
    url, first = session.asked[0]
    assert url == "https://www.googleapis.com/calendar/v3/calendars/c_abc%40group.calendar.google.com/events"
    assert first["singleEvents"] == "true" and "pageToken" not in first
    assert session.asked[1][1]["pageToken"] == "p2"


def test_a_timed_event_over_midnight_covers_both_days_whole() -> None:
    session = Session(
        response(
            {
                "items": [
                    event(
                        "Trip", ({"dateTime": "2026-12-02T22:00:00+02:00"}, {"dateTime": "2026-12-03T10:00:00+02:00"})
                    ),
                    event(
                        "Instant",
                        ({"dateTime": "2026-12-05T10:00:00+02:00"}, {"dateTime": "2026-12-05T10:00:00+02:00"}),
                    ),
                    event("No time", ({}, {})),
                ]
            }
        )
    )
    assert GoogleCalendar(session, CAL, KYIV).events() == [
        TimeOff("Trip", date(2026, 12, 2), date(2026, 12, 3), creator="nadia.s@acme.example"),
        TimeOff("Instant", date(2026, 12, 5), date(2026, 12, 5), creator="nadia.s@acme.example", hours=0.0),
    ]


def test_an_error_answer_raises() -> None:
    with pytest.raises(requests.HTTPError):
        GoogleCalendar(Session(response(Text("no"), status=401)), CAL, KYIV).events()


class Consent:
    def to_json(self) -> str:
        return '{"refresh_token": "r", "client_id": "c", "client_secret": "s", "type": "authorized_user"}'


def test_authorize_saves_the_token_for_the_owner_only(tmp_path: Path) -> None:
    token = tmp_path / "token.json"
    token.write_text("old")
    token.chmod(0o644)
    asked: list[tuple[Path, int]] = []

    def flow(client: Path, port: int) -> Consent:
        asked.append((client, port))
        return Consent()

    authorize(OAuthFiles(tmp_path / "client.json", token), 8765, flow)
    assert asked == [(tmp_path / "client.json", 8765)]
    assert token.read_text() == Consent().to_json()
    assert token.stat().st_mode & 0o777 == 0o600


def test_the_saved_token_gives_a_session(tmp_path: Path) -> None:
    token = tmp_path / "token.json"
    token.write_text(Consent().to_json())
    assert isinstance(session_from(token), requests.Session)


def test_the_chart_reads_the_api_once_consent_is_saved_else_the_ical_address(tmp_path: Path) -> None:
    token = tmp_path / "token.json"
    env = {"TIME_OFF_CALENDAR_ID": CAL, "GOOGLE_CALENDAR_TOKEN_FILE": str(token), "TIME_OFF_ICS_URL": "https://x/a.ics"}
    assert isinstance(gantt.main.time_off_calendar(env, KYIV), IcsCalendar)
    token.write_text(Consent().to_json())
    assert isinstance(gantt.main.time_off_calendar(env, KYIV), GoogleCalendar)
    assert gantt.main.time_off_calendar({"GOOGLE_CALENDAR_TOKEN_FILE": str(tmp_path / "none")}, KYIV) is None


def test_the_authorize_command(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    asked: list[tuple[Path, Path, int]] = []

    def fake(files: OAuthFiles, port: int) -> None:
        asked.append((files.client, files.token, port))

    monkeypatch.setattr(gantt.main, "authorize", fake)
    env = {"GOOGLE_OAUTH_CLIENT_FILE": str(tmp_path / "c.json"), "GOOGLE_CALENDAR_TOKEN_FILE": str(tmp_path / "t.json")}
    monkeypatch.setattr("os.environ", env)
    assert gantt.main.main(["authorize-calendar"]) == 0
    assert asked == [(tmp_path / "c.json", tmp_path / "t.json", 8765)]
