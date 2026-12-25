// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a person chose to be known by in one workspace: their name and their photo, shown wherever they are on the plan.
 *
 * @remarks
 * A choice is the person's own, kept by the address they sign in with; their account and the tracker are never told. The
 * plan names a person by the chart's id, so a choice is put on the one the chart names that address as.
 */
import type { GanttPerson } from '@vikha/domain';
import { initialsOf } from './people.ts';
import { memberByEmail, type Team } from './team.ts';
import { personOnChart, type Matched } from './trackerMatch.ts';

/** The types of photo kept. */
export const PICTURE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

/** A photo, already cut to its visible square: its type and its bytes. */
export interface Picture {
  readonly type: (typeof PICTURE_TYPES)[number];
  readonly bytes: Uint8Array;
}

/** A photo as kept: with the version its address carries, another one for other bytes. */
export interface KeptPicture extends Picture {
  readonly version: string;
}

/** Whose photo is shown: their account's until they chose, none once they took it away, or their own, by its version. */
type PictureChoice = 'account' | 'none' | Pick<KeptPicture, 'version'>;

/** What a person chose, by their address in lower case; no name until they chose one. */
export interface Profile {
  readonly email: string;
  readonly name: string | null;
  readonly picture: PictureChoice;
  /** The address of their account's photo, as of the last time they came in; null when it has none. */
  readonly account: string | null;
}

/** What is changed of it: the name, the photo put in, taken away or left to the account again, or both at once. */
export interface ProfileChange {
  readonly name?: string | undefined;
  readonly picture?: Picture | 'none' | 'account' | undefined;
}

/** The longest address of an account's photo that is kept. */
const MAX_ADDRESS = 2048;

/** The address of an account's photo as it may be shown: an https one; null for any other. */
export function shownAddress(photo: string | null): string | null {
  return photo?.startsWith('https://') === true && photo.length <= MAX_ADDRESS ? photo : null;
}

/** Who the chart names an address as: what people said they are in the tracker, and the team. */
export interface OnChart {
  readonly settings: Matched;
  readonly team: Team;
}

/**
 * What each person of the chart chose, by the chart's id.
 *
 * @security the photo and name shown - where two addresses are one person of the chart, the address the team gives them
 *   counts, never the one that only said so
 */
export function profilesOnChart(kept: readonly Profile[], { settings, team }: OnChart): ReadonlyMap<string, Profile> {
  const chosen = new Map<string, Profile>();
  for (const profile of kept) {
    const person = personOnChart(settings, team, profile.email);
    if (person === null) continue;
    if (!chosen.has(person) || memberByEmail(team, profile.email) === person) chosen.set(person, profile);
  }
  return chosen;
}

/** Where the person's photo of this version is read. */
function pictureAddress(person: string, version: string): string {
  return `/api/people/${encodeURIComponent(person)}/picture?v=${version}`;
}

/**
 * The person as they chose to be known: a name of their choice says it is theirs; the photo is their account's until
 * they chose, null once they took it away.
 */
function known(person: GanttPerson, { name, picture, account }: Profile): GanttPerson {
  const shown: GanttPerson = name === null ? person : { ...person, name, short: initialsOf(name), named: 'person' };
  if (picture === 'account') return account === null ? shown : { ...shown, picture: account };
  return { ...shown, picture: picture === 'none' ? null : pictureAddress(person.id, picture.version) };
}

/** The people of the chart, each as they chose to be known. */
export function withProfiles(people: readonly GanttPerson[], chosen: ReadonlyMap<string, Profile>): GanttPerson[] {
  return people.map((person) => {
    const profile = chosen.get(person.id);
    return profile === undefined ? person : known(person, profile);
  });
}

/** Who the person is, their norm and whether they came by name alone, and nothing else, for an agent, which reads the plan as text. */
export function withoutPicture({ id, name, short, norm, nameOnly }: GanttPerson): GanttPerson {
  return { id, name, short, norm, ...(nameOnly === undefined ? {} : { nameOnly }) };
}
