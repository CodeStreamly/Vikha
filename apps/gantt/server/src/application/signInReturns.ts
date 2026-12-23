// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The one address the provider answers at, and the state that takes the answer on to the address its sign-in began at.
 *
 * @remarks
 * A provider answers only at an address registered with it, and a copy registers one, while its people open it at any
 * of its own. So the state carries the address, marked by the copy, for ten minutes; the registered address sends the
 * answer on, and the address it began at compares the whole state with its cookie before the code is used.
 *
 * @security the registered address, open to anyone - an answer goes on only to one of the copy's own addresses, and
 * only by a state this copy marked within ten minutes
 */
import { isReturn, type ReturnAddresses } from '../domain/copyAddress.ts';
import type { Moment, ReturnMarks } from './accessPorts.ts';

/** How long a begun sign-in waits for its answer, in seconds. */
export const WAITS = 10 * 60;

/** What parts a state: no secret, moment, mark or address of a copy holds it. */
const PART = '~';

/** The copy's own addresses, and the states that lead back to them. */
export class SignInReturns {
  readonly #addresses: ReturnAddresses;
  readonly #marks: ReturnMarks;
  readonly #moment: Moment;

  /** Over these addresses, the states marked with these marks and timed by this clock. */
  constructor(addresses: ReturnAddresses, marks: ReturnMarks, moment: Moment) {
    this.#addresses = addresses;
    this.#marks = marks;
    this.#moment = moment;
  }

  /** The address the provider answers at. */
  registered(): string {
    return this.#addresses.registered;
  }

  /** The state of a sign-in begun now at this address, around its secret. */
  state(secret: string, back: string): string {
    const held = [back, String(this.#moment.seconds()), secret].join(PART);
    return `${held}${PART}${this.#marks.markReturn(held)}`;
  }

  /** The address the sign-in with this state began at; null when the state is not this copy's, ran out, or names an address that is not its own. */
  backOf(state: string): string | null {
    const cut = state.lastIndexOf(PART);
    const held = state.slice(0, cut);
    if (!this.#marks.isReturnMark(held, state.slice(cut + 1))) return null;
    const [back, begunAt] = held.split(PART);
    if (back === undefined || this.#moment.seconds() - Number(begunAt) > WAITS) return null;
    return isReturn(this.#addresses, back) ? back : null;
  }
}
