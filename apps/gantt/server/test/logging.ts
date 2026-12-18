// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The server's log as a test reads it: the lines written while a body runs, each parsed, the sink put back after.
 */
import { LOG } from '../src/interface/log.ts';

/** The log lines written while the body runs, each as its fields; stderr is the sink again after, whatever happens. */
export async function logged<T>(body: () => Promise<T>): Promise<[T, Record<string, unknown>[]]> {
  const lines: string[] = [];
  LOG.sink = { write: (text: string) => lines.push(text) };
  try {
    const result = await body();
    const parsed = lines.map((line): unknown => JSON.parse(line));
    return [
      result,
      parsed.map((line) => (typeof line === 'object' && line !== null ? Object.fromEntries(Object.entries(line)) : {})),
    ];
  } finally {
    LOG.sink = process.stderr;
  }
}
