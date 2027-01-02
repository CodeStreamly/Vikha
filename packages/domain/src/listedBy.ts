// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Anything of a plan listed by the keys it belongs to. */

/** What is listed under a key, in its own order; nothing under a key nobody is listed under. */
export function listedBy<T>(
  all: readonly T[],
  keysOf: (one: T) => readonly (string | null)[],
): (key: string) => readonly T[] {
  const lists = new Map<string | null, T[]>();
  for (const one of all) {
    for (const key of keysOf(one)) {
      const listed = lists.get(key) ?? [];
      listed.push(one);
      lists.set(key, listed);
    }
  }
  return (key) => lists.get(key) ?? [];
}
