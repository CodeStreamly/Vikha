"""Reading the time off calendar from its secret iCal address."""

from __future__ import annotations

from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import requests
from icalendar import Calendar

from vekhacommon.http import HTTP_TIMEOUT, with_retries
from vekhacommon.timeoff import TimeOff


def _as_date(value: date) -> date:
    return value.date() if isinstance(value, datetime) else value


def time_off_events(ics_text: str, tz: ZoneInfo) -> list[TimeOff]:
    """Every event that is not cancelled, with the local days it covers (inclusive) and, for a timed event inside
    one day, its length in hours. The iCal address names no creator."""
    out = []
    for ev in Calendar.from_ical(ics_text).walk("VEVENT"):
        if str(ev.get("STATUS", "")).upper() == "CANCELLED" or ev.get("DTSTART") is None:
            continue
        start = ev.decoded("DTSTART")
        end = ev.decoded("DTEND") if ev.get("DTEND") is not None else start
        hours = None
        if isinstance(start, datetime):  # timed event: the local days it touches
            first = start.astimezone(tz).date()
            last = (end - timedelta(seconds=1)).astimezone(tz).date() if end > start else first
            if first == last:  # part of one day: how long
                hours = (end - start).total_seconds() / 3600
        else:  # all-day event: DTEND is exclusive
            first = start
            last = _as_date(end) - timedelta(days=1) if _as_date(end) > start else start
        out.append(TimeOff(str(ev.get("SUMMARY", "")), first, last, hours=hours))
    return out


class IcsCalendar:
    def __init__(self, url: str, tz: ZoneInfo) -> None:
        self.url, self.tz = url, tz

    def events(self) -> list[TimeOff]:
        r = with_retries(lambda: requests.get(self.url, timeout=HTTP_TIMEOUT), "Time off calendar")
        r.raise_for_status()
        return time_off_events(r.text, self.tz)
