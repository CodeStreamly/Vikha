"""HTTP settings shared by the apps, and retries for temporary failures.

A short hiccup of Jira or the calendar must not cost a whole refresh, so a request
that fails for a temporary reason is sent again after a wait. A definite answer (401, 403, 400, 404, 500…)
is not retried: the server has spoken, waiting only delays the real error.
"""

from __future__ import annotations

import sys
import time
from collections.abc import Callable

import requests

HTTP_TIMEOUT = 30  # seconds, for every call to Jira, Confluence, Slack and the calendar

RETRY_WAITS: tuple[int, ...] = (10, 30, 60)  # seconds to wait before each repeat; the request is tried 1 + 3 times
RETRY_STATUS = {429, 502, 503, 504}  # rate limit and gateway hiccups; 500 is a real fault and surfaces at once
MAX_RETRY_AFTER = 120  # longest wait accepted from a server's Retry-After header

sleep = time.sleep  # replaced in tests


def _retry_after(response: requests.Response) -> int | None:
    """The seconds a Retry-After header asks for, capped; None when it is absent or not a number of seconds (an HTTP
    date is not followed: the next wait of RETRY_WAITS is taken instead)."""
    value = str((getattr(response, "headers", None) or {}).get("Retry-After") or "").strip()
    return min(int(value), MAX_RETRY_AFTER) if value.isdigit() else None


def with_retries(send: Callable[[], requests.Response], what: str, *, safe: bool = True) -> requests.Response:
    """Send the request; on a temporary failure wait and send it again, up to len(RETRY_WAITS) times.

    `safe`: repeating the request cannot do harm (reads, opening a DM, publishing the Home tab).
    For a post (`safe=False`) only failures where the request surely did not take effect are repeated:
    the connection was never made, or Slack answered 429 (rate limited). A read timeout on a post is not
    repeated, since the message may already be there and would appear twice.

    The last response or error is returned or raised as is, so callers keep their own error handling.
    """
    for wait in (*RETRY_WAITS, None):
        try:
            response = send()
        except (requests.ConnectionError, requests.Timeout) as exc:
            if wait is None or (not safe and not isinstance(exc, requests.ConnectionError)):
                raise
            print(f"{what}: {type(exc).__name__}, trying again in {wait}s", file=sys.stderr)
            sleep(wait)
            continue
        status = response.status_code
        if wait is None or status not in RETRY_STATUS or (not safe and status != 429):
            return response
        delay = _retry_after(response) or wait
        print(f"{what}: HTTP {status}, trying again in {delay}s", file=sys.stderr)
        sleep(delay)
    raise AssertionError("unreachable")
