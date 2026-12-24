// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The team as a person may see it: who is on the plan, by the ids money is recorded under.
 *
 * @remarks
 * The names and the weekly hours go to anyone who sees the plan, which carries them; the work email only with the
 * people area. A card, the working weeks and the countries go as the plan already narrowed them (`seenCards.ts`). A person's own days
 * away always go to them, and a colleague's only with the time off area; what waits, where it stands and why somebody is
 * away go only to one who may edit time off and to the person themselves.
 *
 * @security one who sees the plan but not the team's cards - no email, day away or note beyond their rights leaves
 */
import type { GanttPlan, PersonCard, PersonCountry, PersonWeek, TimeOffEntry } from '@vikha/domain';
import type { Viewer } from './seen.ts';
import { isTimeOffWhole, timeOffSeen } from './seenTimeOff.ts';
import { byId, type Team } from './team.ts';
import { filled } from './values.ts';

/** A day or days away; where they stand and why only for one who may know. */
type AwaySeen = Pick<TimeOffEntry, 'from' | 'to' | 'hours'> &
  Partial<Pick<TimeOffEntry, 'note' | 'kind' | 'state' | 'reason' | 'asked' | 'by'>>;

/** A person of the plan; `email` (null: none known), `card`, `weeks`, `countries` and `timeOff` only for one who may see them. */
export interface PersonSeen {
  readonly id: string;
  readonly name: string;
  readonly weekHours: number;
  readonly email?: string | null;
  readonly card?: PersonCard;
  readonly weeks?: readonly PersonWeek[];
  readonly countries?: readonly PersonCountry[];
  readonly timeOff?: readonly AwaySeen[];
}

/** Where time off stands and why, without what the days or their person's row already say. */
function whyOf(away: Partial<TimeOffEntry>): Omit<AwaySeen, 'from' | 'to' | 'hours'> {
  const why = { ...away };
  delete why.id;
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

/** The people of the plan in its order, each as the viewer may see them. */
export function peopleSeen(plan: GanttPlan, team: Team, viewer: Viewer): PersonSeen[] {
  const { people, timeOff } = viewer.access.areas;
  const members = byId(team);
  return plan.people.map(({ id, name, norm, card, weeks, countries }) => ({
    ...{ id, name, weekHours: norm },
    ...(people === 'none' ? {} : { email: filled(members.get(id)?.email) }),
    ...(card === undefined ? {} : { card }),
    ...(weeks === undefined ? {} : { weeks }),
    ...(countries === undefined ? {} : { countries }),
    ...(timeOff === 'none' && viewer.person !== id ? {} : { timeOff: awaySeen(plan, id, viewer) }),
  }));
}
