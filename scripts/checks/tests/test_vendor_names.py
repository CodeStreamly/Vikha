# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Vendor names and telemetry SDK imports stay in the telemetry adapters (and in the docs that explain the rule)."""

from __future__ import annotations

from pathlib import Path

import pytest
import vendor_names

APP = "apps/gantt/gantt/application/errors.py"
PAGE = "apps/gantt/web/src/application/errors.ts"


@pytest.mark.parametrize(
    ("relative", "line"),
    [
        (APP, "# send it to Sentry"),
        (APP, "import sentry_sdk"),
        (APP, "from opentelemetry import trace"),
        (APP, "import opentelemetry.sdk.trace as sdk"),
        (PAGE, "import * as otel from '@opentelemetry/api';"),
        (PAGE, "import { init } from '@sentry/browser';"),
        (PAGE, "const tracer = require('dd-trace');"),
        (PAGE, "const relic = await import('newrelic');"),
        ("apps/gantt/.env.example", "VIKHA_TELEMETRY_ENDPOINT=https://datadog.example"),
        ("AGENTS.md", "Errors go to Honeycomb."),
        ("apps/gantt/README.md", "or New Relic"),
    ],
)
def test_a_vendor_outside_the_adapters_is_found(relative: str, line: str) -> None:
    assert vendor_names.text_findings(relative, f"x\n{line}\n") == [f"{relative}:2: {line}"]


@pytest.mark.parametrize(
    ("relative", "line"),
    [
        ("apps/gantt/gantt/infrastructure/telemetry/otel.py", "from opentelemetry import trace"),
        ("apps/gantt/web/src/infrastructure/telemetry/x.ts", "import { init } from '@sentry/browser';"),
        ("Docs/Quality.md", "Sentry is only an endpoint"),
        (".claude/rules/errors.md", "Datadog, Honeycomb"),
        ("pyproject.toml", '"opentelemetry-sdk==1.45.2",'),
        ("apps/gantt/pyproject.toml", '"opentelemetry-sdk",'),
        ("uv.lock", 'name = "opentelemetry-api"'),
        ("plugins/vikha-time/vendor/claude-code.d.ts", "sentry"),
        (APP, "export type FsEntry = { name: string };"),
        (APP, "The telemetry adapter speaks OpenTelemetry (OTLP)."),
        (APP, "from gantt.infrastructure.telemetry import otel"),
    ],
)
def test_allowed_places_and_lookalikes_pass(relative: str, line: str) -> None:
    assert vendor_names.text_findings(relative, line) == []


def test_the_repository_is_clean_and_unreadable_files_are_skipped(tmp_path: Path) -> None:
    (tmp_path / "b.bin").write_bytes(b"\xff\xfe")
    assert vendor_names.findings(tmp_path / "b.bin", tmp_path) == []
    assert vendor_names.main() == 0
