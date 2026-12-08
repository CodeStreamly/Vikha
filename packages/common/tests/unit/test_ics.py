"""Reading the time off calendar: which local days each event covers (vikhacommon.ics)."""

from datetime import date
from zoneinfo import ZoneInfo

from vikhacommon.ics import time_off_events
from vikhacommon.timeoff import TimeOff

KYIV = ZoneInfo("Europe/Kyiv")

ICS = """BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:1
SUMMARY:Vacation — Omar
DTSTART;VALUE=DATE:20261123
DTEND;VALUE=DATE:20261128
END:VEVENT
BEGIN:VEVENT
UID:2
SUMMARY:Sick leave — Stas
DTSTART;VALUE=DATE:20261119
DTEND;VALUE=DATE:20261120
END:VEVENT
BEGIN:VEVENT
UID:3
SUMMARY:Day off — Lucas
STATUS:CANCELLED
DTSTART;VALUE=DATE:20261119
DTEND;VALUE=DATE:20261120
END:VEVENT
BEGIN:VEVENT
UID:4
SUMMARY:Nadia away
DTSTART:20261120T080000Z
DTEND:20261120T150000Z
END:VEVENT
BEGIN:VEVENT
UID:5
SUMMARY:Trip — Nadia
DTSTART:20261121T200000Z
DTEND:20261122T100000Z
END:VEVENT
END:VCALENDAR
"""


def test_time_off_events_all_day_end_is_exclusive() -> None:
    evs = time_off_events(ICS, KYIV)
    assert TimeOff("Vacation — Omar", date(2026, 11, 23), date(2026, 11, 27)) in evs
    assert TimeOff("Sick leave — Stas", date(2026, 11, 19), date(2026, 11, 19)) in evs
    assert all("Lucas" not in e.summary for e in evs)  # cancelled


def test_a_timed_event_inside_one_day_has_its_hours_and_no_creator() -> None:
    evs = time_off_events(ICS, KYIV)
    assert TimeOff("Nadia away", date(2026, 11, 20), date(2026, 11, 20), creator="", hours=7.0) in evs


def test_a_timed_event_over_two_days_covers_both_as_whole_days() -> None:
    evs = time_off_events(ICS, KYIV)
    assert TimeOff("Trip — Nadia", date(2026, 11, 21), date(2026, 11, 22)) in evs
