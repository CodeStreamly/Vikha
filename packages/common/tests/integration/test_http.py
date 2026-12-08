"""Temporary failures are retried; definite answers and risky repeats are not (vikhacommon.http)."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from contextlib import contextmanager

import pytest
import requests

from vikhacommon import http
from vikhacommon.http import RETRY_WAITS, with_retries
from vikhatest.http import response


@contextmanager
def recorded_waits() -> Iterator[list[float]]:
    """The waits the retries asked for, instead of sleeping."""
    out: list[float] = []
    real = http.sleep
    http.sleep = out.append
    try:
        yield out
    finally:
        http.sleep = real


Answer = int | Exception


def sequence(*answers: Answer) -> tuple[Callable[[], requests.Response], list[Answer]]:
    """A send() that gives these answers in turn: a status code or an exception."""
    calls: list[Answer] = []

    def send() -> requests.Response:
        a = answers[len(calls)]
        calls.append(a)
        if isinstance(a, Exception):
            raise a
        return response(status=a)

    return send, calls


@pytest.mark.parametrize("hiccup", [503, 502, 504, requests.ConnectionError("reset"), requests.ReadTimeout("slow")])
def test_a_temporary_failure_is_retried_until_it_passes(hiccup: Answer) -> None:
    with recorded_waits() as waits:
        send, calls = sequence(hiccup, hiccup, 200)
        assert with_retries(send, "x").status_code == 200
        assert len(calls) == 3 and waits == list(RETRY_WAITS[:2])


@pytest.mark.parametrize("status", [400, 401, 403, 404, 500])
def test_a_definite_answer_is_returned_at_once(status: int) -> None:
    with recorded_waits() as waits:
        send, calls = sequence(status)
        assert with_retries(send, "x").status_code == status
        assert len(calls) == 1 and waits == []


def test_after_the_last_retry_the_failure_is_the_callers() -> None:
    with recorded_waits() as waits:
        send, calls = sequence(503, 503, 503, 503)
        assert with_retries(send, "x").status_code == 503
        assert len(calls) == 1 + len(RETRY_WAITS) and waits == list(RETRY_WAITS)
        send, _ = sequence(*[requests.ConnectionError("down")] * 4)
        with pytest.raises(requests.ConnectionError):
            with_retries(send, "x")


def test_retry_after_is_respected_and_capped() -> None:
    with recorded_waits() as waits:
        calls: list[int] = []

        def send() -> requests.Response:
            calls.append(1)
            return (
                response(status=429, headers={"Retry-After": "7" if len(calls) == 1 else "9999"})
                if len(calls) < 3
                else response(status=200)
            )

        with_retries(send, "x")
        assert waits == [7, http.MAX_RETRY_AFTER]


def test_a_post_is_not_repeated_when_it_may_have_gone_through() -> None:
    with recorded_waits() as waits:
        send, calls = sequence(requests.ReadTimeout("sent, no answer"))
        with pytest.raises(requests.ReadTimeout):
            with_retries(send, "x", safe=False)
        send, calls = sequence(503)
        assert with_retries(send, "x", safe=False).status_code == 503 and len(calls) == 1
        assert waits == []


def test_a_post_is_repeated_when_it_surely_did_not_go_through() -> None:
    with recorded_waits() as waits:
        send, calls = sequence(requests.ConnectTimeout("no connection"), 429, 200)
        assert with_retries(send, "x", safe=False).status_code == 200 and len(calls) == 3
        assert waits == list(RETRY_WAITS[:2])
