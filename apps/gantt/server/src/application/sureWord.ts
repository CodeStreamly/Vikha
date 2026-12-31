// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How long a server may go by what it last read of something another server may change: five seconds from the moment
 * it asked, and not at all once it is told of a change.
 *
 * @remarks
 * Being told only takes the word back; reading gives it. A server may be stopped between two requests while its clock
 * goes on, so the age is counted from the clock, never by a timer, and a clock set back leaves nothing sure.
 */
import type { Moment } from './accessPorts.ts';

/** How long a word is good for, in seconds. */
const SURE_FOR = 5;

/** A question on its way: the second it was asked, and the last change told by then. */
export interface Asked {
  readonly at: number;
  readonly told: object;
}

/** The last word on what is held, and whether it is still good. */
export class SureWord {
  readonly #moment: Moment;
  #told: object = {};
  #at: number | null = null;

  /** By this clock; no word yet. */
  constructor(moment: Moment) {
    this.#moment = moment;
  }

  /** The question asked now, to give back once what it answered is held. */
  asking(): Asked {
    return { at: this.#moment.seconds(), told: this.#told };
  }

  /** What the question answered is held: a sure word from when it was asked, unless a change was told since. */
  give({ at, told }: Asked): void {
    this.#at = told === this.#told ? at : null;
  }

  /** A change was told: neither the word nor a question on its way is good any more. */
  takeBack(): void {
    this.#told = {};
    this.#at = null;
  }

  /** What is held is about to be another: there is no word until a question gives it. */
  doubt(): void {
    this.#at = null;
  }

  /** Whether what is held may be gone by. */
  isGood(): boolean {
    if (this.#at === null) return false;
    const age = this.#moment.seconds() - this.#at;
    return age >= 0 && age < SURE_FOR;
  }
}
