"""An error nobody caught still reaches the reporter: in the main thread, in another thread, and in the server."""

import sys
import threading
from pathlib import Path

import pytest
from serving import FakeReporter, services

from gantt.interface.server import serve
from gantt.interface.services import Site
from gantt.main import install_hooks


def crash() -> None:
    msg = "nobody caught this"
    raise RuntimeError(msg)


def test_the_main_thread_reports_then_prints(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(sys, "excepthook", sys.__excepthook__)
    monkeypatch.setattr(threading, "excepthook", threading.__excepthook__)
    reporter = FakeReporter()
    install_hooks(reporter)
    error = RuntimeError("nobody caught this")
    sys.excepthook(RuntimeError, error, None)
    assert reporter.reports == [(error, {"source": "main"})]
    assert "RuntimeError: nobody caught this" in capsys.readouterr().err


def test_another_thread_reports_then_hands_on(monkeypatch: pytest.MonkeyPatch) -> None:
    handed: list[str] = []

    def before(args: threading.ExceptHookArgs) -> None:
        handed.append(str(args.exc_value))

    monkeypatch.setattr(threading, "excepthook", before)
    monkeypatch.setattr(sys, "excepthook", sys.__excepthook__)
    reporter = FakeReporter()
    install_hooks(reporter)
    worker = threading.Thread(target=crash, name="refresh-worker")
    worker.start()
    worker.join()
    assert [(str(e), c) for e, c in reporter.reports] == [
        ("nobody caught this", {"source": "thread", "thread": "refresh-worker"})
    ]
    assert handed == ["nobody caught this"]


def test_an_error_outside_any_route_is_reported_by_the_server(tmp_path: Path) -> None:
    reporter = FakeReporter()
    srv = serve(services(tmp_path, reporter), Site(tmp_path), 0)
    caught: list[RuntimeError] = []
    try:
        crash()
    except RuntimeError as exc:
        srv.handle_error(None, ("127.0.0.1", 50000))
        caught.append(exc)
    finally:
        srv.server_close()
    assert [error for error, _ in reporter.reports] == caught
    assert [(str(e), c) for e, c in reporter.reports] == [
        ("nobody caught this", {"source": "server", "client": "('127.0.0.1', 50000)"})
    ]
