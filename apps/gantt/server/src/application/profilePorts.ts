// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the profiles' use cases need from outside: the names and photos a workspace keeps. */
import type { KeptPicture, Profile, ProfileChange } from '../domain/profile.ts';

/** What is kept of a person: what they changed, or the address of the photo their account has now, null for none. */
export interface KeptChange extends ProfileChange {
  readonly account?: string | null | undefined;
}

/** The names and photos the people of a workspace chose, one of each a person, by their address in lower case. */
export interface ProfilesStore {
  /** What everybody chose, a photo by its version alone. */
  all(): Promise<readonly Profile[]>;
  /** The photo this person put in; null when they show none of their own. */
  picture(email: string): Promise<KeptPicture | null>;
  /** Keep the change in place of what it changes; a photo taken away or replaced is gone for good. */
  keep(email: string, change: KeptChange): Promise<void>;
}
