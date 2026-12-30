// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One step at a time: what a service runs through its line starts only once every step asked before it is over; a step
 * many ask for at once waits there once.
 */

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

/** One step of a line for everyone who asks before it begins: run once for them all, and again for who asks after. */
export class SharedStep<T> {
  readonly #line: Serial;
  readonly #step: () => Promise<T>;
  #waiting: Promise<T> | null = null;

  /** The step, run in its turn on this line. */
  constructor(line: Serial, step: () => Promise<T>) {
    this.#line = line;
    this.#step = step;
  }

  /** What the step answers, or fails with, the next time it runs. */
  ask(): Promise<T> {
    this.#waiting ??= this.#line.run(() => {
      this.#waiting = null;
      return this.#step();
    });
    return this.#waiting;
  }
}
