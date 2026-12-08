"""The NBU adapter: what it asks and how it reads the answer (a fake session, never the network)."""

from datetime import date

import pytest
import requests

from gantt.infrastructure.nbu import NBU, NbuApi
from vikhatest.http import Text, response


class Session:
    def __init__(self, answer: requests.Response) -> None:
        self.answer, self.asked = answer, [""]

    def get(self, url: str, *, params: dict[str, str], timeout: float) -> requests.Response:
        self.asked = [url, str(params), str(timeout)]
        return self.answer


def test_hryvnias_per_unit_of_that_day() -> None:
    session = Session(response([{"r030": 978, "txt": "Euro", "rate": 48.3, "cc": "EUR", "exchangedate": "01.12.2026"}]))
    assert NbuApi(session).uah(date(2026, 12, 1), "EUR") == 48.3
    assert session.asked == [NBU, "{'valcode': 'EUR', 'date': '20261201', 'json': ''}", "8"]


def test_no_rate_for_a_currency_the_nbu_does_not_set() -> None:
    assert NbuApi(Session(response([]))).uah(date(2026, 12, 1), "USDT") is None


def test_an_error_answer_raises() -> None:
    with pytest.raises(requests.HTTPError):
        NbuApi(Session(response(Text("busy"), status=503))).uah(date(2026, 12, 1), "EUR")
