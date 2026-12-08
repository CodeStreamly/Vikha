"""The HTTP server: the handler bound to its services, and errors that escape a request reported."""

from __future__ import annotations

import sys
from http.server import ThreadingHTTPServer

from gantt.application.ports import ErrorReporter
from gantt.interface.http import PlanHandler
from gantt.interface.services import Services, Site

LOCAL_HOSTS = frozenset({"127.0.0.1", "localhost"})


class ReportingServer(ThreadingHTTPServer):
    """A threading server whose errors outside any route (a broken connection mid-answer) reach the reporter."""

    reporter: ErrorReporter

    def handle_error(self, request: object, client_address: object) -> None:  # noqa: ARG002 - socketserver's signature
        error = sys.exception()
        if error is not None:
            self.reporter.report(error, {"source": "server", "client": str(client_address)})


def make_handler(services: Services, site: Site) -> type[PlanHandler]:
    """A PlanHandler bound to these services, the page's folder and the hosts it answers on."""
    bound_services, bound_static, bound_hosts = services, site.static, LOCAL_HOSTS | site.hosts

    class BoundPlanHandler(PlanHandler):
        services = bound_services
        static = bound_static
        hosts = bound_hosts

    return BoundPlanHandler


def serve(services: Services, site: Site, port: int) -> ReportingServer:
    """The server bound to the port, not serving yet."""
    server = ReportingServer(("0.0.0.0", port), make_handler(services, site))  # noqa: S104 - inside the container
    server.reporter = services.reporter
    return server
