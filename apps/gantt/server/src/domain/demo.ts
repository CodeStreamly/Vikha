// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo workspace a copy with none makes for the first person who signs in: the invented seed's team, with that
 * person in it as the owner, connected to nothing.
 *
 * @remarks
 * Its plan and money come from the seed too (the task cache and the payments file), put in by the use case.
 */
import type { TeamToml } from './team.ts';
import type { WorkspaceDraft } from './workspace.ts';

/** The demo workspace's name. */
export const DEMO_NAME = 'Demo';

/** The first person to come into an empty copy: their id at the sign-in server, email and name. */
export interface Newcomer {
  readonly id: string;
  readonly email: string;
  readonly name: string;
}

/** The seed's team with the newcomer in it: the seed's person with their email, else one more person. */
export function demoTeam(seed: TeamToml, newcomer: Newcomer): TeamToml {
  const people = seed.person ?? [];
  const email = newcomer.email.toLowerCase();
  if (people.some((person) => person.email?.toLowerCase() === email)) return seed;
  const added = { name: newcomer.name, account: newcomer.id, email };
  return { ...seed, person: [...people, added] };
}

/** The demo workspace for this newcomer, its owner, over the seed's team: no tracker, no calendar, no token. */
export function demoDraft(seed: TeamToml, newcomer: Newcomer): WorkspaceDraft {
  const tracker = { site: '', project: '', email: '', prioritiesPage: '' };
  const settings = {
    tracker,
    timeOff: { calendarId: '' },
    team: demoTeam(seed, newcomer),
    origin: 'demo' as const,
    owner: newcomer.email.toLowerCase(),
  };
  return { name: DEMO_NAME, settings, secrets: { trackerToken: '', timeOffAddress: '' } };
}
