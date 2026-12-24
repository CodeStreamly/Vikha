// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Test data of what people chose to be known by: the store in memory, a small photo of each type and its address, and
 * the service over the fixtures' team.
 *
 * @remarks
 * A photo is its type's first bytes and one letter more, so two of them differ. Pinned by
 * `test/smoke/profileFactories.test.ts`.
 */
import { ProfilesService } from '../src/application/profiles.ts';
import type { AccountPhoto, ProfilesStore } from '../src/application/profilePorts.ts';
import type { KeptPicture, Picture, Profile, ProfileChange } from '../src/domain/profile.ts';
import type { TrackerMatches } from '../src/domain/workspace.ts';
import { makeEmail } from './factories.ts';
import { teamFile } from './support.ts';

/** How each type begins. */
const BEGINS: Readonly<Record<Picture['type'], readonly number[]>> = {
  'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00],
  'image/jpeg': [0xff, 0xd8, 0xff, 0xe0],
  'image/webp': [0x52, 0x49, 0x46, 0x46],
};

/** A photo of this type, one letter telling it from another. */
export function makePicture(letter = 'a', type: Picture['type'] = 'image/png'): Picture {
  return { type, bytes: Buffer.concat([Buffer.from(BEGINS[type]), Buffer.from(letter)]) };
}

/** The photo as the page sends it. */
export function dataAddress({ type, bytes }: Picture): string {
  return `data:${type};base64,${Buffer.from(bytes).toString('base64')}`;
}

/** What Dana chose: nothing yet, unless given. */
export function makeProfile(over: Partial<Profile> = {}): Profile {
  return { email: makeEmail(), name: null, picture: 'account', account: null, ...over };
}

/** The profiles kept in memory; a photo's version is its last letter. */
export class MemoryProfiles implements ProfilesStore {
  readonly kept = new Map<string, { profile: Profile; picture: KeptPicture | null }>();

  /** The store with these chosen before, their photos kept nowhere. */
  constructor(...given: readonly Profile[]) {
    for (const profile of given) this.kept.set(profile.email, { profile, picture: null });
  }

  /** What everybody chose. */
  all(): Promise<readonly Profile[]> {
    return Promise.resolve([...this.kept.values()].map(({ profile }) => profile));
  }

  /** The photo this person put in. */
  picture(email: string): Promise<KeptPicture | null> {
    return Promise.resolve(this.kept.get(email)?.picture ?? null);
  }

  /** Keep the change in place of what it changes. */
  keep(email: string, change: ProfileChange | AccountPhoto): Promise<void> {
    const { profile, picture } = this.kept.get(email) ?? { profile: makeProfile({ email }), picture: null };
    if ('name' in change || 'account' in change) this.kept.set(email, { profile: { ...profile, ...change }, picture });
    else if (typeof change.picture === 'string') {
      this.kept.set(email, { profile: { ...profile, picture: change.picture }, picture: null });
    } else {
      const version = Buffer.from(change.picture.bytes).toString('latin1').slice(-1);
      this.kept.set(email, { profile: { ...profile, picture: { version } }, picture: { ...change.picture, version } });
    }
    return Promise.resolve();
  }
}

/** The profiles over this store, for the fixtures' team (Dana, dev-1, by her email; Pat, pm-1, with none). */
export function profilesOver(store: ProfilesStore, matches?: TrackerMatches): ProfilesService {
  return new ProfilesService({ store, team: teamFile(), matches });
}
