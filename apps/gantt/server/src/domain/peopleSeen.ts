// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The team as a person may see it: who is on the plan, by the ids money is recorded under.
 *
 * @remarks
 * The names and the weekly hours go to anyone who sees the plan, which carries them; the hours a month Settings gives
 * somebody only to who sees the load and to themselves, as the settings do (`settingsSeen.ts`); the work email only with the
 * people area. A card, the working weeks, the countries and the leave of a year go as the plan already narrowed them
 * (`seenCards.ts`), the leave worked out as the page shows it. A person's own days away always go to them, and a colleague's only with the time off area; what waits, where it stands and why somebody is
 * away go only to one who may edit time off and to the person themselves.
 *
 * @security one who sees the plan but not the team's cards - no email, day away or note beyond their rights leaves
 */
import {
  leaveYearsOf,
  type GanttPerson,
  type GanttPlan,
  type LeaveYear,
  type LoadRules,
  type PersonCard,
  type PersonCountry,
  type PersonWeek,
  type TimeOffEntry,
} from '@vikha/domain';
import type { Viewer } from './seen.ts';
import { isTimeOffWhole, timeOffSeen } from './seenTimeOff.ts';
import { byId, type Team } from './team.ts';
import { filled } from './values.ts';

/** A day or days away; where they stand and why only for one who may know. */
type AwaySeen = Pick<TimeOffEntry, 'from' | 'to' | 'hours'> &
  Partial<Pick<TimeOffEntry, 'id' | 'note' | 'kind' | 'state' | 'reason' | 'asked' | 'by'>>;

/** A person of the plan; `email` (null: none known), `card`, `weeks`, `countries`, `leave` (empty: not counted) and `timeOff` only for one who may see them. */
export interface PersonSeen {
  readonly id: string;
  readonly name: string;
  readonly weekHours: number;
  /** The hours a month Settings gives them: their norm in place of `weekHours`; only on one it gives them, to who sees the load or them. */
  readonly monthHours?: number;
  /** Set on one only a history names, as the plan says it (`GanttPerson`). */
  readonly nameOnly?: true;
  readonly email?: string | null;
  readonly card?: PersonCard;
  readonly weeks?: readonly PersonWeek[];
  readonly countries?: readonly PersonCountry[];
  readonly leave?: readonly LeaveYear[];
  readonly timeOff?: readonly AwaySeen[];
}

/** Where time off stands and why, and the id it is decided on by, without what its days or its person's row already say. */
function whyOf(away: Partial<TimeOffEntry>): Omit<AwaySeen, 'from' | 'to' | 'hours'> {
  const why = { ...away };
  delete why.person;
  delete why.log;
  return why;
}

/** The person's days away, each saying where it stands and why when the viewer may know. */
function awaySeen(plan: GanttPlan, id: string, viewer: Viewer): AwaySeen[] {
  const isWhole = isTimeOffWhole(viewer, id);
  const own = plan.timeOff.filter((away) => away.person === id);
  return timeOffSeen(own, viewer).map(({ from, to, hours, ...away }) => ({
    from,
    to,
    hours,
    ...(isWhole ? whyOf(away) : {}),
  }));
}

/** What is kept on a person as the plan holds it, their leave worked out with their hours a month from Settings. */
function keptOn(
  plan: GanttPlan,
  person: GanttPerson,
  hoursMonth: number | undefined,
): Pick<PersonSeen, 'card' | 'weeks' | 'countries' | 'leave'> {
  const { card, weeks, countries, leave } = person;
  return {
    ...(card === undefined ? {} : { card }),
    ...(weeks === undefined ? {} : { weeks }),
    ...(countries === undefined ? {} : { countries }),
    ...(leave === undefined ? {} : { leave: leaveYearsOf(plan, person, hoursMonth) }),
  };
}

/** The hours a month Settings gives a person, told to one who sees the load and to the person themselves. */
function hoursSeen({ access, person }: Viewer, id: string, hours: number | undefined): Pick<PersonSeen, 'monthHours'> {
  const isTold = access.areas.load !== 'none' || person === id;
  return isTold && hours !== undefined ? { monthHours: hours } : {};
}

/** What the people are read with beside the plan: the team, the hours a month Settings gives some of them, and whose records the viewer is sent. */
interface PeopleKnown extends Pick<LoadRules, 'hoursMonth'> {
  readonly team: Team;
  readonly reached: ReadonlySet<string>;
}

/** The people of the plan in its order, each as the viewer may see them; one there by name alone with that said and nothing else. */
export function peopleSeen(plan: GanttPlan, { team, hoursMonth, reached }: PeopleKnown, viewer: Viewer): PersonSeen[] {
  const { people, timeOff } = viewer.access.areas;
  const members = byId(team);
  return plan.people.map((person) => {
    const { id, name, norm } = person;
    if (!reached.has(id)) return { id, name, weekHours: norm, nameOnly: true };
    return {
      ...{ id, name, weekHours: norm },
      ...hoursSeen(viewer, id, hoursMonth.get(id)),
      ...(people === 'none' ? {} : { email: filled(members.get(id)?.email) }),
      ...keptOn(plan, person, hoursMonth.get(id)),
      ...(timeOff === 'none' && viewer.person !== id ? {} : { timeOff: awaySeen(plan, id, viewer) }),
    };
  });
}
