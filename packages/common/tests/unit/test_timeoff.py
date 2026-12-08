"""Who a time off event is for, and a person's days off as config.toml writes them."""

from datetime import date

import pytest

from vikhacommon.timeoff import TimeOff, day_range, is_for


def test_whole_word_any_case_any_alias() -> None:
    ev = TimeOff("Vacation — omer", date(2026, 12, 1), date(2026, 12, 2))
    assert is_for(ev, ["Omar", "Omer"])
    assert not is_for(TimeOff("Vacation — Omeriya", ev.first, ev.last), ["Omer"])
    assert not is_for(ev, ["", "Lucas"])


def test_day_range_reads_one_day_or_an_inclusive_range() -> None:
    assert day_range("A", "2026-11-18") == (date(2026, 11, 18), date(2026, 11, 18))
    assert day_range("A", "2026-11-23..2026-11-27") == (date(2026, 11, 23), date(2026, 11, 27))


def test_day_range_names_the_person_on_a_bad_date() -> None:
    with pytest.raises(ValueError, match=r"person A: bad away date '2026-11-31'"):
        day_range("A", "2026-11-31")
