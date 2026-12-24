// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a workspace keeps, in the tests' memory: each record under its id, in the order they were kept. */
export class MemoryKept<T> {
  readonly kept: Map<string, T>;

  /** The store with these kept before. */
  constructor(given: readonly T[], idOf: (record: T) => string) {
    this.kept = new Map(given.map((record) => [idOf(record), record]));
  }

  /** Every one, in the order they were kept. */
  all(): Promise<readonly T[]> {
    return Promise.resolve([...this.kept.values()]);
  }
}
