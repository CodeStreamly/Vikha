// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** One step at a time: what a service runs through its line starts only once every step asked before it is over. */

/** A line of steps run one after another, a failed step not stopping the next. */
export class Serial {
  #queue: Promise<unknown> = Promise.resolve();

  /** Runs the step after every step asked before it; answers what the step answers. */
  run<T>(step: () => Promise<T>): Promise<T> {
    const next = this.#queue.then(step);
    this.#queue = Promise.allSettled([next]);
    return next;
  }
}
