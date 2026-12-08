"""Nothing of money, secrets or emails leaves in an error report: each is replaced by its marker."""

import pytest

from gantt.application.scrub import HRN, scrub, scrubbed_context


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Paid $1,200.50 today", "Paid [money] today"),
        ("got 1200 USD back", "got [money] back"),
        ("EUR 300 due", "[money] due"),
        (f"1 200,50 {HRN} paid", "[money] paid"),
        ("300 hrn", "[money]"),
        ("5 €", "[money]"),
        ("Authorization: Bearer abc.def", "Authorization: [secret]"),
        ("header Authorization=Basic dXNlcjpw", "header Authorization=[secret]"),
        ("sent Bearer xyz", "sent Bearer [secret]"),
        ("token=abc123&page=1", "token=[secret]&page=1"),
        ('{"password": "hunter2"}', '{"password": "[secret]"}'),
        ("api_key: XYZ", "api_key: [secret]"),
        ("jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig", "jwt [secret]"),
        ("key 0123456789abcdef0123456789abcdef end", "key [secret] end"),
        ("mail dana@acme.example now", "mail [email] now"),
    ],
)
def test_what_is_replaced(text: str, expected: str) -> None:
    assert scrub(text) == expected


@pytest.mark.parametrize(
    "text",
    [
        'File "/Users/dev/Projects/Vikha/apps/gantt/gantt/interface/http.py", line 12, in do_GET',
        "PL-1 has 3 receipts on 2026-12-03",
        "HTTP 502 for CR-12",
        "test_a_fee_with_its_payments_and_log_kept_changed_and_removed",
    ],
)
def test_what_is_kept(text: str) -> None:
    assert scrub(text) == text


def test_a_context_loses_money_and_secrets_by_key_and_keeps_the_request_id() -> None:
    context = {
        "request_id": "0123456789abcdef0123456789abcdef",
        "amount": "1200",
        "session_token": "abc",
        "path": "/api/payments/PL-1",
        "note": "from dana@acme.example",
    }
    assert scrubbed_context(context) == {
        "request_id": "0123456789abcdef0123456789abcdef",
        "amount": "[money]",
        "session_token": "[secret]",
        "path": "/api/payments/PL-1",
        "note": "from [email]",
    }
