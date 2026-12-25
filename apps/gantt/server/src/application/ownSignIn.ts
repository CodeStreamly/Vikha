// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Signing in with the client a copy keeps of its own, and connecting calendars with it, as it stands at this moment: a
 * client kept, replaced or removed holds from the next request, with no restart.
 *
 * @remarks
 * What is kept is read once, at the start, and held here: a copy is one process, and every change of its client goes
 * through this one. Changes go one after the other, so what is held is always the last one kept.
 */
import type { CalendarAccounts, CopyClients, Identities } from './ports.ts';
import type { KeptClient } from './signInPorts.ts';
import type { ClientInUse, PassingAccount } from './signInTrialPorts.ts';

/** What a copy does with a client of its own: signs people in, and asks accounts for their calendars. */
interface ClientUses {
  readonly identities: Identities;
  readonly calendars: CalendarAccounts;
}

/** The client in use, and what the copy does with it. */
interface Held extends ClientUses {
  readonly client: ClientInUse;
}

/** The copy's own client, held while the copy runs. */
export class OwnSignIn {
  readonly #clients: CopyClients;
  readonly #usesOf: (client: KeptClient) => ClientUses;
  #held: Held | null;
  #last: Promise<unknown> = Promise.resolve();

  /** Over the clients kept, each one used this way; this one kept already (null: none). */
  private constructor(clients: CopyClients, usesOf: (client: KeptClient) => ClientUses, kept: ClientInUse | null) {
    this.#clients = clients;
    this.#usesOf = usesOf;
    this.#held = kept === null ? null : { client: kept, ...usesOf(kept) };
  }

  /** What the copy keeps now, used this way. */
  static async open(clients: CopyClients, usesOf: (client: KeptClient) => ClientUses): Promise<OwnSignIn> {
    return new OwnSignIn(clients, usesOf, await clients.kept());
  }

  /** Signing in with the client kept now; null while none is. */
  identities(): Identities | null {
    return this.#held?.identities ?? null;
  }

  /** Asking accounts for their calendars with the client kept now; null while none is. */
  calendars(): CalendarAccounts | null {
    return this.#held?.calendars ?? null;
  }

  /**
   * Take the client of this trial, passed by this account, into use in place of the one kept: the next sign-in is with
   * it, and it is given; null, and nothing changed, when that trial is no longer the one kept.
   */
  keep(attempt: string, by: PassingAccount): Promise<ClientInUse | null> {
    return this.#next(async () => {
      const client = await this.#clients.keep(attempt, by);
      if (client !== null) this.#held = { client, ...this.#usesOf(client) };
      return client;
    });
  }

  /**
   * Keep no client: nobody signs in with it any more.
   *
   * @remarks
   * Its sessions end before the copy counts as one without sign-in, so a change that fails leaves it closed.
   */
  remove(): Promise<void> {
    return this.#next(async () => {
      await this.#clients.remove();
      this.#held = null;
    });
  }

  /** The client in use now; null while none is. */
  inUse(): ClientInUse | null {
    return this.#held?.client ?? null;
  }

  /** The change made after the one before it, however that one ended: its own caller is told. */
  #next<T>(change: () => Promise<T>): Promise<T> {
    const made = this.#last.then(change, change);
    this.#last = made;
    return made;
  }
}
