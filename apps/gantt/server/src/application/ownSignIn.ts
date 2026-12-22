// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Signing in with the client a copy keeps of its own, as it stands at this moment: a client kept, replaced or removed
 * holds from the next request, with no restart.
 *
 * @remarks
 * What is kept is read once, at the start, and held here: a copy is one process, and every change of its client goes
 * through this one. Changes go one after the other, so what is held is always the last one kept.
 */
import type { CopyClients, Identities } from './ports.ts';
import type { CopyClient, KeptClient } from './signInPorts.ts';

/** The copy's own client, held while the copy runs. */
export class OwnSignIn {
  readonly #clients: CopyClients;
  readonly #identitiesOf: (client: KeptClient) => Identities;
  #held: Identities | null;
  #last: Promise<void> = Promise.resolve();

  /** Over the clients kept, signing in with each one this way; this one kept already (null: none). */
  private constructor(clients: CopyClients, identitiesOf: (client: KeptClient) => Identities, kept: KeptClient | null) {
    this.#clients = clients;
    this.#identitiesOf = identitiesOf;
    this.#held = kept === null ? null : identitiesOf(kept);
  }

  /** What the copy keeps now, signing in with it this way. */
  static async open(clients: CopyClients, identitiesOf: (client: KeptClient) => Identities): Promise<OwnSignIn> {
    return new OwnSignIn(clients, identitiesOf, await clients.kept());
  }

  /** Signing in with the client kept now; null while none is. */
  identities(): Identities | null {
    return this.#held;
  }

  /** Keep this client in place of the one kept, saying who set it: the next sign-in is with it. */
  keep(client: CopyClient, by: string): Promise<void> {
    return this.#next(async () => {
      this.#held = this.#identitiesOf(await this.#clients.keep(client, by));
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

  /** The change made after the one before it, however that one ended: its own caller is told. */
  #next(change: () => Promise<void>): Promise<void> {
    this.#last = this.#last.then(change, change);
    return this.#last;
  }
}
