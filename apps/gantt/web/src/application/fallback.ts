// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A read the page can do without: its value, or null once its failure is reported.
 */
import type { ErrorReporter, ReportContext } from './ports.ts';

/** The value `read` resolves to, or null when it rejects, after the rejection went to the reporter. */
export async function orReported<T>(
  read: () => Promise<T>,
  reporter: ErrorReporter,
  context: ReportContext,
): Promise<T | null> {
  try {
    return await read();
  } catch (error: unknown) {
    reporter.report(error, context);
    return null;
  }
}
