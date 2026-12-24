// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The viewer's own name and photo, as their teammates see them in this workspace (#393, #434): changed in «My settings».
 *
 * @remarks
 * A photo taken away is gone from the server at once, yet the page offers to put it back until it is left: the page keeps
 * the picture itself meanwhile, since what it shows is only its address.
 */
import type { PersonFace, PersonFacePatch } from '../../../design-system/index.d.ts';
import { RequestRefusedError, type ErrorReporter } from './ports.ts';
import { reportedUnless } from './reporting.ts';

/** A photo as the server takes it: a picture's `data:` address, none, or the account's own. */
type SentPicture = `data:${string}` | 'account' | null;

/** A person's name and photo as the server takes them. */
export interface SentFace {
  readonly name: string;
  readonly picture: SentPicture;
}

/** A change as the server takes it: the name, the photo, or both at once. */
export type ProfileChange = Partial<SentFace>;

/** Where a person's name and photo are kept. */
export interface ProfileStore {
  /** The photo the person put in, as a `data:` address; null when they show none of their own. */
  picture(person: string): Promise<`data:${string}` | null>;
  /** Keep the change of this person, null for one the plan does not name yet; rejects with the reason to show. */
  keep(person: string | null, change: ProfileChange): Promise<void>;
}

/** Where the server gives the photos people put in. */
const OURS = '/api/people/';

/** Whether the address holds the picture itself. */
function isPicture(address: string): address is `data:${string}` {
  return address.startsWith('data:');
}

/**
 * How a person asked for the first time wants to be seen, as the server takes it.
 *
 * @remarks
 * Their account's photo (null: it has none) left as it was filled in is their account's, whatever it is later; so is
 * none left out where there was none to begin with. One they took away is none.
 */
export function faceOf({ name, picture }: PersonFace, account: string | null): SentFace {
  if (picture === null) return { name, picture: account === null ? 'account' : null };
  return { name, picture: isPicture(picture) ? picture : 'account' };
}

/** Who just joined, as their sign-in knows them: their id on the plan (null: not on it yet) and their account's photo. */
interface Joined {
  readonly member: string | null;
  readonly picture: string | null;
}

/** Keep how whoever just joined wants to be seen; rejects with the reason to show, any but the server's refusal reported. */
export function keepFace(
  { store, reporter }: { readonly store: Pick<ProfileStore, 'keep'>; readonly reporter: ErrorReporter },
  { member, picture }: Joined,
  face: PersonFace,
): Promise<void> {
  const expected = { kind: RequestRefusedError, action: 'keep the name and photo of who joined' };
  return reportedUnless(reporter, expected, () => store.keep(member, faceOf(face, picture)));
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
  async #sent(person: string, picture: string | null): Promise<SentPicture> {
    if (picture === null) {
      this.#gone = await this.#store.picture(person);
      return null;
    }
    if (isPicture(picture)) return picture;
    return picture.startsWith(OURS) ? this.#gone : 'account';
  }
}
