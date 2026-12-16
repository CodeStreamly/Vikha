// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Error reports leave the server only through here: JSON lines on stderr, and OpenTelemetry when configured.
 *
 * @remarks
 * `reporterFrom(env)` picks the adapters: the stderr line always; OpenTelemetry (OTLP over HTTP) too when
 * `VIKHA_TELEMETRY_ENDPOINT` (the traces endpoint, a full URL) or the standard `OTEL_EXPORTER_OTLP_ENDPOINT` /
 * `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` is set. Which service receives the spans is that endpoint and nothing else.
 */
import type { ErrorReporter } from '../../application/ports.ts';
import { filled } from '../../domain/values.ts';
import { OtelReporter, providerFrom } from './otel.ts';
import { StderrReporter } from './stderr.ts';

/** The variables any of which turns spans on. */
const ENDPOINTS = [
  'VIKHA_TELEMETRY_ENDPOINT',
  'OTEL_EXPORTER_OTLP_ENDPOINT',
  'OTEL_EXPORTER_OTLP_TRACES_ENDPOINT',
] as const;

/** Several reporters as one: each gets every report, in order. */
export class Reporters implements ErrorReporter {
  readonly #reporters: readonly ErrorReporter[];

  /** These reporters, in this order. */
  constructor(...reporters: ErrorReporter[]) {
    this.#reporters = reporters;
  }

  /** Hand the report to each. */
  report(error: unknown, context: Readonly<Record<string, string>>): void {
    for (const reporter of this.#reporters) reporter.report(error, context);
  }
}

/** The stderr reporter, and OpenTelemetry beside it when an endpoint is configured. */
export function reporterFrom(env: Readonly<Record<string, string | undefined>>): ErrorReporter {
  if (!ENDPOINTS.some((name) => filled(env[name]) !== null)) return new StderrReporter();
  return new Reporters(new StderrReporter(), new OtelReporter(providerFrom(env)));
}
