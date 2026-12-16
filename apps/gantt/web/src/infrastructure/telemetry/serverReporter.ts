// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's ErrorReporter: each report goes, scrubbed, to the local server, which forwards it to its telemetry.
 *
 * @remarks
 * The page bundles no telemetry library (no npm code runs in the page): the server's OpenTelemetry exporter is the
 * one way out. When the server cannot take a report, the report is written as one JSON line to the console's error
 * stream, with why it was not sent, so it is never lost without a trace.
 */
import { errorReport } from '../../application/report.ts';
import type { ErrorReporter } from '../../application/ports.ts';
import { jsonRequest } from '../serverAnswer.ts';

/** What fetch gives this module: whether the server took the report. */
interface Posted {
  readonly ok: boolean;
  readonly status: number;
}

/** A POST of a JSON body to the local server. */
type Post = (input: string, init: { method: 'POST'; headers: Record<string, string>; body: string }) => Promise<Posted>;

/** Where a report goes when the server cannot take it: one line of text. */
type Line = (line: string) => void;

/** The console's error stream, the browser's stderr: the last place a report goes. */
export const consoleLine: Line = (line) => {
  console.error(line);
};

/** The reporter that posts each report to `POST /api/errors`, and writes it to `fallback` when the post fails. */
export function serverReporter(post: Post, fallback: Line): ErrorReporter {
  return {
    report(error, context) {
      const body = errorReport(error, context);
      const unsent = (why: string): void => {
        fallback(JSON.stringify({ level: 'error', unsent: why, ...body }));
      };
      void post('/api/errors', jsonRequest('POST', body)).then(
        (reply) => {
          if (!reply.ok) unsent(`HTTP ${String(reply.status)}`);
        },
        (failure: unknown) => {
          unsent(String(failure));
        },
      );
    },
  };
}
