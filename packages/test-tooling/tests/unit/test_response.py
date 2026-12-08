"""The fake network answer reads like a real one."""

from vikhatest.http import response


def test_a_json_body_with_status_and_headers() -> None:
    r = response({"ok": True}, status=429, headers={"Retry-After": "5"})
    assert r.text == '{"ok": true}'
    assert r.status_code == 429
    assert dict(r.headers) == {"Retry-After": "5"}


def test_a_text_body() -> None:
    assert response(text="BEGIN:VCALENDAR").text == "BEGIN:VCALENDAR"
