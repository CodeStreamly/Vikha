// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The saves of each task in a line of their own, so that those of one go one after another and those of two do not wait. */
import { Serial } from '@vikha/domain';

/** A line of saves for each task, by its key. */
export class TaskLines {
  readonly #lines = new Map<string, Serial>();

  /** The line of this task. */
  of(key: string): Serial {
    const line = this.#lines.get(key) ?? new Serial();
    this.#lines.set(key, line);
    return line;
  }

  /** Wait until every save asked before is over, whatever came of it. */
  async over(): Promise<void> {
    await Promise.all([...this.#lines.values()].map((line) => line.run(() => Promise.resolve())));
  }

  /**
   * Hold the saves of these tasks once those before are over; resolves to what lets them go on.
   *
   * @remarks
   * The place is taken in every line at once, and in a line but once: two that hold the same tasks would else wait for
   * each other for good.
   */
  async hold(keys: readonly string[]): Promise<() => void> {
    const ends: (() => void)[] = [];
    const held = (begin: () => void): Promise<void> =>
      new Promise((end) => {
        ends.push(end);
        begin();
      });
    const begun = (line: Serial): Promise<void> =>
      new Promise((begin) => {
        void line.run(() => held(begin));
      });
    await Promise.all([...new Set(keys)].map((key) => begun(this.of(key))));
    return () => {
      for (const end of ends) end();
    };
  }
}
