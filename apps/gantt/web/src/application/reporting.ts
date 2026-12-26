// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A use case's work whose failure is reported, always or unless it is the kind the person is told about.
 */
import type { ErrorReporter } from './ports.ts';

/** What a failure is when it is expected: its error class, and the action a report of any other names. */
interface Expected {
  readonly kind: abstract new (...args: never[]) => Error;
  readonly action: string;
}

/** What a report of a failure names, and which failures are expected, so not reported. */
interface Reporting {
  readonly action: string;
  readonly isExpected: (error: unknown) => boolean;
}

/** Do the work; a failure is reported as this action unless it is an expected one, and rejects as it was thrown. */
export async function reportedWhen<T>(
  reporter: ErrorReporter,
  { action, isExpected }: Reporting,
  work: () => Promise<T>,
): Promise<T> {
  try {
    return await work();
  } catch (error: unknown) {
    if (!isExpected(error)) reporter.report(error, { action });
    throw error;
  }
}

/** Do the work; a failure is reported as this action, and rejects. */
export function reported<T>(reporter: ErrorReporter, action: string, work: () => Promise<T>): Promise<T> {
  return reportedWhen(reporter, { action, isExpected: () => false }, work);
}

/**
 * Do the work; a failure is reported unless it is the expected kind, and rejects either way.
 *
 * @remarks
 * The expected kind is the server's answer to the person (a refusal, a stale save), shown where they are, and no
 * fault of the page.
 */
export function reportedUnless<T>(reporter: ErrorReporter, expected: Expected, work: () => Promise<T>): Promise<T> {
  return reportedWhen(
    reporter,
    { action: expected.action, isExpected: (error) => error instanceof expected.kind },
    work,
  );
}
