// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo workspace made for whoever starts a workspace from the example: the invented studio's team, with that person
 * in the PM's seat as the owner, connected to nothing but the invented tracker.
 *
 * @remarks
 * Its money, procurements and members are put in through their use cases (`application/demo.ts`): the invented
 * studio's life up to the day it was made, which is the day it is caught up to; each later day it is opened on adds
 * the days between.
 */
import { calledBy, cardOf, type Newcomer } from './newcomers.ts';
import type { TeamToml } from './team.ts';
import { originOf, type Workspace, type WorkspaceDraft, type WorkspaceSettings } from './workspace.ts';

/** The name of a demo nobody named. */
export const DEMO_NAME = 'Demo';

/** Where the demo starts: its name, the day it is made, and the id of the PM's seat the newcomer takes. */
interface DemoStart {
  readonly name: string;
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
      person.account === seat ? { ...person, name: calledBy(newcomer), email } : person,
    );
    return { ...seed, person: seated };
  }
  return { ...seed, person: [...people, cardOf(newcomer, email)] };
}

/** The demo workspace for this newcomer, its owner, over the seed's team, made on its day: no tracker, no calendar, no token. */
export function demoDraft(seed: TeamToml, newcomer: Newcomer, start: DemoStart): WorkspaceDraft {
  const tracker = { site: '', projects: [], email: '', prioritiesPage: '' };
  const settings = {
    tracker,
    timeOff: { calendarId: '' },
    team: demoTeam(seed, newcomer, start.seat),
    origin: 'demo' as const,
    owner: newcomer.email.toLowerCase(),
    madeOn: start.made,
    caughtUpTo: start.made,
  };
  return { name: start.name, settings, secrets: { trackerToken: '', timeOffAddress: '' } };
}

/**
 * The day a demo was last caught up to, when today is later: null for a demo caught up to today, for a demo made
 * before days were kept, and for any other workspace.
 */
export function behindDay(settings: WorkspaceSettings | undefined, today: string): string | null {
  const day = settings?.caughtUpTo;
  if (settings === undefined || originOf(settings) !== 'demo' || day === undefined) return null;
  return day < today ? day : null;
}

/** The held team with each person's time off as the studio's team gives it; the newcomer in the seat stays. */
export function withTimeOff(held: TeamToml, studio: TeamToml): TeamToml {
  const away = new Map((studio.person ?? []).map((person) => [person.account, person.away]));
  return { ...held, person: (held.person ?? []).map((person) => ({ ...person, away: away.get(person.account) })) };
}

/** The demo caught up to this day over the studio's team by then; null when it is not behind that day any more. */
export function demoCaughtUp(demo: Workspace, studio: TeamToml, upTo: string): Workspace | null {
  if (behindDay(demo.settings, upTo) === null) return null;
  const team = withTimeOff(demo.settings.team ?? {}, studio);
  return { ...demo, settings: { ...demo.settings, team, caughtUpTo: upTo } };
}
