// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Error reports as OpenTelemetry spans, exported over OTLP/HTTP to the configured endpoint.
 *
 * @remarks
 * Each report is a span `vikha.error` with status ERROR, the scrubbed context as its attributes and one `exception`
 * event whose message and stack trace are scrubbed before the span is ended and queued.
 */
import { SpanStatusCode, type Tracer } from '@opentelemetry/api';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace';
import type { ErrorReporter } from '../../application/ports.ts';
import { scrub, scrubbedContext } from '../../application/scrub.ts';
import { filled } from '../../domain/values.ts';
import { errorName, errorText } from './stderr.ts';

/** A tracer provider exporting in batches to `VIKHA_TELEMETRY_ENDPOINT`, else to the standard OTEL_* endpoint. */
export function providerFrom(env: Readonly<Record<string, string | undefined>>): TracerProvider {
  const endpoint = filled(env['VIKHA_TELEMETRY_ENDPOINT']);
  const exporter = new OTLPTraceExporter(endpoint === null ? {} : { url: endpoint });
  return new TracerProvider({
    resource: resourceFromAttributes({ 'service.name': filled(env['OTEL_SERVICE_NAME']) ?? 'vikha' }),
    spanProcessors: [new BatchSpanProcessor({ exporter })],
  });
}

/** Reports errors as spans of this provider's tracer. */
export class OtelReporter implements ErrorReporter {
  readonly #tracer: Tracer;

  /** A reporter on the provider's tracer `vikha`. */
  constructor(provider: TracerProvider) {
    this.#tracer = provider.getTracer('vikha');
  }

  /** One span for the error. */
  report(error: unknown, context: Readonly<Record<string, string>>): void {
    const attributes = Object.fromEntries(
      Object.entries(scrubbedContext(context)).map(([key, value]) => [`vikha.${key}`, value]),
    );
    const span = this.#tracer.startSpan('vikha.error', { attributes });
    const stack = error instanceof Error ? (error.stack ?? '') : '';
    span.addEvent('exception', {
      'exception.type': errorName(error),
      'exception.message': scrub(errorText(error)),
      'exception.stacktrace': scrub(stack),
    });
    span.setStatus({ code: SpanStatusCode.ERROR, message: errorName(error) });
    span.end();
  }
}
