"""An HTTP handler that answers in JSON only, gives each request an id and logs JSON lines with it."""

from __future__ import annotations

import json
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler

from gantt.interface.bodies import request_id
from gantt.interface.log import log_line


class JsonHandler(BaseHTTPRequestHandler):
    """Every answer JSON with the request's id in `X-Request-Id`; every log line JSON with it too."""

    _request_id: str | None = None

    @property
    def request_id(self) -> str:
        """This request's id: the caller's `X-Request-Id` when safe, else a new one."""
        if self._request_id is None:
            self._request_id = request_id(self.headers.get("X-Request-Id") if hasattr(self, "headers") else None)
        return self._request_id

    def parse_request(self) -> bool:
        self._request_id = None
        return super().parse_request()

    def send_error(self, code: int, message: str | None = None, explain: str | None = None) -> None:
        """Every error answer is JSON with a readable message, never http.server's HTML page."""
        self._json(code, {"error": message or explain or HTTPStatus(code).phrase})

    def _fields(self) -> dict[str, str | int]:
        path = self.path.split("?")[0] if hasattr(self, "path") else ""
        return {"request_id": self.request_id, "method": self.command or "", "path": path}

    def log_request(self, code: int | str = "-", size: int | str = "-") -> None:
        fields = self._fields()
        if fields["path"] != "/health":
            log_line("info", f"answered {code}, {size} bytes", {**fields, "status": str(code)})

    def log_message(self, format: str, *args: object) -> None:  # noqa: A002 - http.server's signature
        log_line("info", format % args, self._fields())

    def log_error(self, format: str, *args: object) -> None:  # noqa: A002 - http.server's signature
        log_line("error", format % args, self._fields())

    def _json(self, status: int, obj: object) -> None:
        self._send(status, json.dumps(obj, ensure_ascii=False).encode(), "application/json; charset=utf-8")

    def _send(self, status: int, body: bytes, ctype: str) -> None:
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Request-Id", self.request_id)
        self.end_headers()
        self.wfile.write(body)
