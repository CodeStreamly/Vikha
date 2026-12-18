// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo workspace a copy with none makes for the first person who signs in: the invented studio's team, with that
 * person in the PM's seat as the owner, connected to nothing but the invented tracker.
 *
 * @remarks
 * Its money, procurements and members are put in through their use cases (`application/demo.ts`), dated from the day
 * it was made.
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

/** Where the demo starts: the day it is made, and the id of the PM's seat the newcomer takes. */
interface DemoStart {
  readonly made: string;
  readonly seat: string;
}

/**
 * The seed's team with the newcomer in it: the seed's person with their email; else in the seat's place, under their
 * own name and email; else one more person.
 */
export function demoTeam(seed: TeamToml, newcomer: Newcomer, seat: string): TeamToml {
  const people = seed.person ?? [];
  const email = newcomer.email.toLowerCase();
  if (people.some((person) => person.email?.toLowerCase() === email)) return seed;
  if (people.some((person) => person.account === seat)) {
    const seated = people.map((person) =>
      person.account === seat ? { ...person, name: newcomer.name, email } : person,
    );
    return { ...seed, person: seated };
  }
  const added = { name: newcomer.name, account: newcomer.id, email };
  return { ...seed, person: [...people, added] };
}

/** The demo workspace for this newcomer, its owner, over the seed's team, made on its day: no tracker, no calendar, no token. */
export function demoDraft(seed: TeamToml, newcomer: Newcomer, start: DemoStart): WorkspaceDraft {
  const tracker = { site: '', project: '', email: '', prioritiesPage: '' };
  const settings = {
    tracker,
    timeOff: { calendarId: '' },
    team: demoTeam(seed, newcomer, start.seat),
    origin: 'demo' as const,
    owner: newcomer.email.toLowerCase(),
    madeOn: start.made,
  };
  return { name: DEMO_NAME, settings, secrets: { trackerToken: '', timeOffAddress: '' } };
}
