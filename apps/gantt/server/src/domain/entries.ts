// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Values by key, cut down to some of their keys. */

/** The entries whose key passes. */
export function entriesWhere<T>(
  entries: Readonly<Record<string, T>>,
  passes: (key: string) => boolean,
): Record<string, T> {
  return Object.fromEntries(Object.entries(entries).filter(([key]) => passes(key)));
}
