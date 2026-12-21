// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the fakes that answer from a table share: an answer per key from the table (a key not in it: none), or one
 * failure for every key, and each key asked kept in order.
 */
export class TableAnswers<T> {
  readonly asked: string[] = [];
  readonly #table: Readonly<Record<string, T>> | Error;

  /** Answer from this table, or fail every read with this error. */
  constructor(table: Readonly<Record<string, T>> | Error = {}) {
    this.#table = table;
  }

  /** The key's answer, null when the table lacks it, or the failure; the key kept. */
  protected answerOf(key: string): Promise<T | null> {
    this.asked.push(key);
    if (this.#table instanceof Error) return Promise.reject(this.#table);
    return Promise.resolve(this.#table[key] ?? null);
  }
}
