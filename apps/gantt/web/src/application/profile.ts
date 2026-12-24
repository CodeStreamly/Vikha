// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The viewer's own name and photo, as their teammates see them in this workspace (#393, #434): changed in «My settings».
 *
 * @remarks
 * A photo taken away is gone from the server at once, yet the page offers to put it back until it is left: the page keeps
 * the picture itself meanwhile, since what it shows is only its address.
 */
import type { PersonFacePatch } from '../../../design-system/index.d.ts';

/** A change as the server takes it: the name, or the photo as a `data:` address, none, or the account's own again. */
export type ProfileChange = { readonly name: string } | { readonly picture: `data:${string}` | 'account' | null };

/** Where a person's name and photo are kept. */
export interface ProfileStore {
  /** The photo the person put in, as a `data:` address; null when they show none of their own. */
  picture(person: string): Promise<`data:${string}` | null>;
  /** Keep the change; rejects with the reason the settings show. */
  keep(person: string, change: ProfileChange): Promise<void>;
}

/** Where the server gives the photos people put in. */
const OURS = '/api/people/';

/** Whether the address holds the picture itself. */
function isPicture(address: string): address is `data:${string}` {
  return address.startsWith('data:');
}

/** Saves the viewer's own name and photo, and puts back the photo they took away. */
export class ProfileKeeper {
  readonly #store: ProfileStore;
  #gone: `data:${string}` | null = null;

  /** Over this store. */
  constructor(store: ProfileStore) {
    this.#store = store;
  }

  /** Save what the settings changed; a photo is its own picture, the address it was shown by, or null for none. */
  async save(person: string, patch: PersonFacePatch): Promise<void> {
    const change = 'name' in patch ? patch : { picture: await this.#sent(person, patch.picture) };
    await this.#store.keep(person, change);
  }

  /** The photo as the server takes it: the one taken away by the picture remembered, any other site's as the account's. */
  async #sent(person: string, picture: string | null): Promise<`data:${string}` | 'account' | null> {
    if (picture === null) {
      this.#gone = await this.#store.picture(person);
      return null;
    }
    if (isPicture(picture)) return picture;
    return picture.startsWith(OURS) ? this.#gone : 'account';
  }
}
