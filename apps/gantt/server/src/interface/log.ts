// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The server's log: one JSON line per event on stderr, with the request id when there is one.
 */
import { stamp, writeLine, type LineSink } from '../common/jsonLines.ts';

/** Where log lines go: stderr; a test may read them instead. */
export const LOG: { sink: LineSink } = { sink: process.stderr };

/** Write one line: time, level, message, then the fields (`request_id`, `method`, `path`, `status`). */
export function logLine(level: string, message: string, fields: Readonly<Record<string, string>> = {}): void {
  writeLine({ time: stamp(), level, message, ...fields }, LOG.sink);
}
