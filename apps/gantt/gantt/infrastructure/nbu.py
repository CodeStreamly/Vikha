"""The National Bank of Ukraine's official exchange rates (application.ports.NbuRates).

`GET https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?valcode=EUR&date=20261201&json` answers
`[{"r030": 978, "txt": "Євро", "rate": 48.12, "cc": "EUR", "exchangedate": "01.12.2026"}]`: hryvnias per one unit
(https://bank.gov.ua/ua/open-data/api-dev). An empty list means the NBU sets no rate for that currency (USDT, for
one). The page waits on this while a person fills the receipt form, so it is asked once with a short timeout and
no retries: the form says the NBU did not answer and asks for the bank's rate.
"""
from __future__ import annotations

from datetime import date
from typing import Protocol

import requests
from pydantic import BaseModel, TypeAdapter

NBU = "https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange"
TIMEOUT = 8  # seconds


class _NbuRate(BaseModel):
    cc: str
    rate: float


ANSWER = TypeAdapter(list[_NbuRate])


class Getter(Protocol):
    """The part of requests.Session used here (tests give a fake)."""

    def get(self, url: str, *, params: dict[str, str], timeout: float) -> requests.Response: ...


class NbuApi:
    def __init__(self, session: Getter) -> None:
        self._session = session

    def uah(self, day: date, currency: str) -> float | None:
        response = self._session.get(NBU, params={"valcode": currency, "date": day.strftime("%Y%m%d"), "json": ""},
                                     timeout=TIMEOUT)
        response.raise_for_status()
        rates = [r.rate for r in ANSWER.validate_json(response.content) if r.cc == currency and r.rate > 0]
        return rates[0] if rates else None
