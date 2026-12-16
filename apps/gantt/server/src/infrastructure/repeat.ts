// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A job run again and again on a timer, its failures reported, never holding the process open.
 */
import type { ErrorReporter } from '../application/ports.ts';

/** Run the job every `everyMs` milliseconds; a failed run is reported and the next one runs as planned. */
export function repeat(everyMs: number, job: () => Promise<unknown>, reporter: ErrorReporter): void {
  const timer = setInterval(() => {
    job().catch((error: unknown) => {
      reporter.report(error, { source: 'repeat' });
    });
  }, everyMs);
  timer.unref();
}
