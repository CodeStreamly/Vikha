// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A value read again now and taken up later, so the page shows everything it read again in one draw. */

/** A value as last read and taken up. */
export class LastRead<T> {
  readonly #read: () => Promise<T>;
  #value: T;

  /** Read this way; `before` until the first read is taken up. */
  constructor(read: () => Promise<T>, before: T) {
    this.#read = read;
    this.#value = before;
  }

  /** The value taken up last. */
  value(): T {
    return this.#value;
  }

  /** Read it again, rejecting as the read does with the value kept; what is returned takes the new one up. */
  async again(): Promise<() => void> {
    const value = await this.#read();
    return () => {
      this.keep(value);
    };
  }

  /** Take this value up, as a save's answer is. */
  keep(value: T): void {
    this.#value = value;
  }
}
