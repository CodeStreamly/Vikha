// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What people chose to be known by in the workspace: kept by the person themselves, read by whoever sees them.
 *
 * @security a person's name and photo - only the person themselves changes them, the owner included in the refusal, and a
 *   photo is given only to one who is sent the records that name that person
 */
import type { GanttPlan } from '@vikha/domain';
import { peopleReached } from '../domain/seen.ts';
import {
  profilesOnChart,
  shownAddress,
  type KeptPicture,
  type OnChart,
  type Profile,
  type ProfileChange,
} from '../domain/profile.ts';
import { viewerOf, type Asker, type AuthoredCopy } from './author.ts';
import type { TeamSource } from './ports.ts';
import type { ProfilesStore } from './profilePorts.ts';
import type { SignedIn } from './signInPorts.ts';

/** What the profiles are read over: where they are kept, the team, and who said they are who in the tracker. */
interface ProfileSources extends Pick<OnChart, 'settings'> {
  readonly store: ProfilesStore;
  readonly team: TeamSource;
}

/** The profiles of one workspace. */
export class ProfilesService {
  readonly #sources: ProfileSources;

  /** Over this store, for the chart this team and these settings name. */
  constructor(sources: ProfileSources) {
    this.#sources = sources;
  }

  /** What each person of the chart chose, by the chart's id. */
  async chosen(): Promise<ReadonlyMap<string, Profile>> {
    const { store, team, settings } = this.#sources;
    const kept = await store.all();
    return kept.length === 0 ? new Map() : profilesOnChart(kept, { settings, team: await team.read() });
  }

  /** The photo this person of the chart put in; null when they show none of their own. */
  async pictureOf(person: string): Promise<KeptPicture | null> {
    const profile = (await this.chosen()).get(person);
    return profile === undefined ? null : this.#sources.store.picture(profile.email);
  }

  /** The person with this address came in and their account has this photo now: kept when it is not the one kept. */
  async cameIn(email: string, photo: string | null): Promise<void> {
    const [key, account] = [email.toLowerCase(), shownAddress(photo)];
    const kept = (await this.#sources.store.all()).find((profile) => profile.email === key);
    if ((kept?.account ?? null) !== account) await this.#sources.store.keep(key, { account });
  }

  /** Keep the change for the person with this address, any case. */
  keep(email: string, change: ProfileChange): Promise<void> {
    return this.#sources.store.keep(email.toLowerCase(), change);
  }
}

/** Someone's name or photo asked to be changed by another person. */
export class NotThemselvesError extends Error {
  /** The error's name, as reports show it. */
  override readonly name = 'NotThemselvesError';
}

/** What a profile is changed in: the copy that knows who asks, and the profiles. */
interface ProfileKeeping {
  readonly copy: AuthoredCopy;
  readonly profiles: ProfilesService;
}

/** One whose address is known. */
type Known = Asker & { readonly email: string };

/**
 * Keep the change of this person of the plan (null: one the plan does not name) as the one asking.
 *
 * @throws NotThemselvesError when they are not that person.
 */
export async function changeProfile(
  { copy, profiles }: ProfileKeeping,
  asker: Known,
  asked: { readonly person: string | null; readonly change: ProfileChange },
): Promise<void> {
  const { person } = await viewerOf(copy, asker);
  if (person !== asked.person) throw new NotThemselvesError('Only the person themselves changes their name and photo');
  await profiles.keep(asker.email, asked.change);
}

/**
 * The person came into the workspace: their teammates see their account's photo until they choose.
 *
 * @security an account's photo - kept only for the person themselves, by an address their account vouches for; somebody
 *   only named on a team never brings one up
 */
export async function photoOfEntered(
  { copy, profiles }: ProfileKeeping,
  { email, picture, emailVerified }: Pick<SignedIn, 'email' | 'picture' | 'emailVerified'>,
): Promise<void> {
  if (copy.held() !== null && emailVerified) await profiles.cameIn(email, picture);
}

/** A plan as last built. */
interface LastPlan {
  last(): Promise<{ readonly plan: GanttPlan }>;
}

/** The photo this person put in, for one who is sent the records that name them; null for anyone else and where there is none. */
export async function pictureSeen(
  { copy, profiles, plans }: ProfileKeeping & { readonly plans: LastPlan },
  asker: Asker,
  person: string,
): Promise<KeptPicture | null> {
  const people = peopleReached((await plans.last()).plan, await viewerOf(copy, asker));
  return people.some(({ id }) => id === person) ? profiles.pictureOf(person) : null;
}
