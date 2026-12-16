// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One JSON object per line on a stream, each line one write.
 *
 * @remarks
 * Log lines and error reports share stderr; a line written as one call is never glued to another, so every line parses
 * on its own.
 */

/** Where lines go: stderr, or a stream a test reads. */
export interface LineSink {
  /** Write the text whole. */
  write(text: string): unknown;
}

/** Write the document as one JSON line, UTF-8 kept as is. */
export function writeLine(document: Readonly<Record<string, unknown>>, sink: LineSink): void {
  sink.write(`${JSON.stringify(document)}\n`);
}

/** Now, as the lines write it: UTC to the millisecond, `2026-12-10T08:45:24.050+00:00`. */
export function stamp(): string {
  return new Date().toISOString().replace('Z', '+00:00');
}
