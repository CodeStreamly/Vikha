"""The composition root: reads the environment, builds every adapter, wires them into the service, serves.

- `ATLASSIAN_EMAIL`, `ATLASSIAN_API_TOKEN` (or the desk's `CONFLUENCE_EMAIL`, `CONFLUENCE_TOKEN`): the Atlassian
  account, read only. Without it the chart serves the cache and «Refresh» says why it failed.
- `ATLASSIAN_SITE`: the workspace's Atlassian site, e.g. https://example.atlassian.net; required with the account.
- `JIRA_PROJECT`: the Jira project key the chart reads; required with the account.
- `PRIORITIES_PAGE_ID`: the Confluence page whose table ranks the projects; without it no priorities.
- The team's time off calendar: through the Google Calendar API when `TIME_OFF_CALENDAR_ID` is set
  and `python -m gantt authorize-calendar` has saved the PM's consent (`GOOGLE_CALENDAR_TOKEN_FILE`, from the OAuth
  client in `GOOGLE_OAUTH_CLIENT_FILE`; infrastructure/google_calendar.py says why); else its secret iCal address
  `TIME_OFF_ICS_URL`, which names no creator and so misses events whose title names nobody; else only
  config.toml's `away` counts.
- `TEAM_FILE`: the team file, config.toml (people, norms, timezone): /team/config.toml by default.
- `PAYMENTS_FILE`: the PM's payments file (/finance/payments.json), read only by `import-payments`: our database is
  the master of payments from then on.
- `CACHE_DIR`: the Jira cache (/data). `STATIC_DIR`: the built page (web/dist). `PORT`: 8080.
- `ALLOWED_HOSTS`: host names the server answers on besides 127.0.0.1 and localhost, comma-separated
  (compose.yaml: vikha.local and OrbStack's own name); any other Host header gets 403.
- The product's version is not set here: it is version.txt at the repository's root (/app in the image), written by
  release-please and answered at /health.
- `VIKHA_TELEMETRY_ENDPOINT` (an OTLP/HTTP traces URL), or the standard `OTEL_EXPORTER_OTLP_ENDPOINT` /
  `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` (and `OTEL_SERVICE_NAME`, vikha by default): error reports also go there as
  OpenTelemetry spans; without them, only as JSON lines on stderr (infrastructure/telemetry).
- `DATABASE_URL`: the Gantt's PostgreSQL (the local Supabase's, as the role `vikha`); required. Migrations run at start.
  `DATABASE_PASSWORD_FILE`: its password, read from this file (a Docker secret) and kept out of the URL.
"""

from __future__ import annotations

import os
import sys
import threading
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from types import TracebackType
from zoneinfo import ZoneInfo

import requests

from gantt.application.money import Books, CostsService, PaymentsService, RateService
from gantt.application.ports import ErrorReporter, JiraItems, Priorities, TimeOffCalendar
from gantt.application.refresh import PlanService, PlanSources
from gantt.infrastructure.atlassian import Atlassian, CachedItems, ConfluencePriorities, JiraApi, JiraCache, JiraMirror
from gantt.infrastructure.database import DbCosts, DbPayments, DbRates, DbSettings, migrate, pool
from gantt.infrastructure.files import JsonPaymentsFile, SystemClock, TomlTeamFile, product_version
from gantt.infrastructure.google_calendar import GoogleCalendar, OAuthFiles, authorize, session_from
from gantt.infrastructure.nbu import NbuApi
from gantt.infrastructure.telemetry import reporter_from
from gantt.interface.log import log_line
from gantt.interface.server import ReportingServer, serve
from gantt.interface.services import Services, Site
from vikhacommon.ics import IcsCalendar

APP = Path(__file__).resolve().parents[1]
# The repository's root here, /app in the image: version.txt is there in both (the Dockerfile copies it in).
VERSION_FILE = Path(__file__).resolve().parents[3] / "version.txt"


class NoCredentials(CachedItems):
    """JiraItems without an account: serves the cache, and a pull says what is missing."""

    def pull(self) -> None:
        msg = "No Atlassian settings: set ATLASSIAN_SITE, JIRA_PROJECT, ATLASSIAN_EMAIL and ATLASSIAN_API_TOKEN"
        raise RuntimeError(msg)


@dataclass(frozen=True)
class Wired:
    services: Services
    payments_file: JsonPaymentsFile


def wire(env: Mapping[str, str], reporter: ErrorReporter) -> Wired:
    """Every adapter and service, over the database (migrated first)."""
    secret = env.get("DATABASE_PASSWORD_FILE")
    connections = pool(env["DATABASE_URL"], Path(secret).read_text().strip() if secret else None)
    with connections.connection() as conn:
        applied = migrate(conn)
    log_line("info", f"Database migrations applied: {', '.join(applied) or 'none'}")
    team_file = TomlTeamFile(Path(env.get("TEAM_FILE", "/team/config.toml")))
    tz = ZoneInfo(team_file.read().timezone)
    clock = SystemClock(tz)
    site = env.get("ATLASSIAN_SITE", "").rstrip("/")
    jira, priorities = atlassian(env, tz)
    payments, costs = DbPayments(connections), DbCosts(connections)
    plan = PlanService(
        PlanSources(
            jira=jira,
            team=team_file,
            payments=payments,
            clock=clock,
            priorities=priorities,
            calendar=time_off_calendar(env, tz),
            costs=costs,
            jira_base=f"{site}/browse/" if site else "",
        )
    )
    services = Services(
        plan=plan,
        settings=DbSettings(connections),
        money=PaymentsService(Books(payments, plan, clock)),
        rates=RateService(NbuApi(requests.Session()), DbRates(connections), clock),
        costs=CostsService(costs, Books(payments, plan, clock)),
        version=product_version(VERSION_FILE),
        reporter=reporter,
    )
    return Wired(services, JsonPaymentsFile(Path(env.get("PAYMENTS_FILE", "/finance/payments.json")), tz))


def atlassian(env: Mapping[str, str], tz: ZoneInfo) -> tuple[JiraItems, Priorities | None]:
    """Jira mirrored into the cache, and the priorities page, when the account is set; else the cache alone."""
    cache = JiraCache(Path(env.get("CACHE_DIR", "/data")) / "jira")
    email = env.get("ATLASSIAN_EMAIL") or env.get("CONFLUENCE_EMAIL")
    token = env.get("ATLASSIAN_API_TOKEN") or env.get("CONFLUENCE_TOKEN")
    site, project = env.get("ATLASSIAN_SITE", "").rstrip("/"), env.get("JIRA_PROJECT", "")
    if not (email and token and site and project):
        return NoCredentials(cache), None
    session: requests.Session = Atlassian(site, email, token).session()
    page = env.get("PRIORITIES_PAGE_ID")
    priorities = ConfluencePriorities(site, session, page) if page else None
    return JiraMirror(JiraApi(site, session, project), cache, tz), priorities


def time_off_calendar(env: Mapping[str, str], tz: ZoneInfo) -> TimeOffCalendar | None:
    """The API when the PM has given consent, else the iCal address, else none."""
    calendar_id, ics = env.get("TIME_OFF_CALENDAR_ID"), env.get("TIME_OFF_ICS_URL")
    token = _token_file(env)
    if calendar_id and token.is_file():
        return GoogleCalendar(session_from(token), calendar_id, tz)
    return IcsCalendar(ics, tz) if ics else None


def _token_file(env: Mapping[str, str]) -> Path:
    return Path(env.get("GOOGLE_CALENDAR_TOKEN_FILE", "/secrets/google-calendar-token.json"))


def authorize_calendar(env: Mapping[str, str]) -> int:
    """`python -m gantt authorize-calendar`: the PM's consent to read the calendars, once (compose service
    `calendar-auth`, which publishes the flow's port)."""
    client = Path(env.get("GOOGLE_OAUTH_CLIENT_FILE", "/secrets/google-oauth-client.json"))
    authorize(OAuthFiles(client, _token_file(env)), int(env.get("OAUTH_PORT", "8765")))
    print(f"Saved {_token_file(env)}. Restart the chart: docker compose up -d", file=sys.stderr)
    return 0


def start(env: Mapping[str, str], reporter: ErrorReporter | None = None) -> ReportingServer:
    """Wire everything and bind the server (not serving yet); reports go to `reporter`, else as the env says."""
    static = Path(env.get("STATIC_DIR", str(APP / "web" / "dist")))
    hosts = frozenset(h.strip().lower() for h in env.get("ALLOWED_HOSTS", "").split(",") if h.strip())
    services = wire(env, reporter or reporter_from(env)).services
    return serve(services, Site(static, hosts), int(env.get("PORT", "8080")))


def install_hooks(reporter: ErrorReporter) -> None:
    """Errors nobody caught, in the main thread or any other, are reported, then handled as Python would."""
    on_main, on_thread = sys.__excepthook__, threading.excepthook

    def main_hook(kind: type[BaseException], error: BaseException, trace: TracebackType | None) -> None:
        reporter.report(error, {"source": "main"})
        on_main(kind, error, trace)

    def thread_hook(args: threading.ExceptHookArgs) -> None:
        if args.exc_value is not None:
            reporter.report(args.exc_value, {"source": "thread", "thread": args.thread.name if args.thread else ""})
        on_thread(args)

    sys.excepthook, threading.excepthook = main_hook, thread_hook


def import_payments(env: Mapping[str, str]) -> int:
    """`python -m gantt import-payments`: the PM's payments file into the empty database, once."""
    wired = wire(env, reporter_from(env))
    gaps = wired.services.money.import_file(wired.payments_file)
    imported = len(wired.services.plan.last().plan.get("payments", []))
    print(f"Imported; {imported} payments on the chart.", file=sys.stderr)
    for gap in gaps:
        print(f"  {gap}", file=sys.stderr)
    return 0


def main(argv: list[str] | None = None) -> int:
    args, env = sys.argv[1:] if argv is None else argv, dict(os.environ)
    if args == ["import-payments"]:
        return import_payments(env)
    if args == ["authorize-calendar"]:
        return authorize_calendar(env)
    reporter = reporter_from(env)
    install_hooks(reporter)
    server = start(env, reporter)
    log_line("info", f"Vikha on port {server.server_address[1]}")
    server.serve_forever()
    return 0
