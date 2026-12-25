// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which people a plan is sent with, and how much of each.
 *
 * @remarks
 * Those the records sent are of come with what is theirs: their days away, their card, their leave, as far as the one
 * who looks may see them. Whoever only a history sent names, a task's, a payment's, a card's or any other, comes by
 * name alone, so that the line can say who made it: nothing of theirs is sent, and whom it would name is not looked for.
 *
 * @security every plan sent - a person is read and changed only by one who is sent the records that are of them, never
 *   for a line of a history alone
 */
import { withAuthors, type GanttPerson, type GanttPlan } from '@vikha/domain';
import type { Looking } from './looking.ts';
import { withCardSeen } from './seenCards.ts';
import { timeOffSeen } from './seenTimeOff.ts';
import { DEFAULT_WEEK_HOURS } from './team.ts';

/** Who the person is and that it is all that is sent of them, with the weekly hours of anyone nothing is known of. */
function byName({ id, name, short }: GanttPerson): GanttPerson {
  return { id, name, short, norm: DEFAULT_WEEK_HOURS, nameOnly: true };
}

/** The plan with its own people and, by name alone, whoever else of everybody its histories name. */
export function withAuthorsNamed(plan: GanttPlan, everybody: readonly GanttPerson[]): GanttPlan {
  return withAuthors(plan, everybody, byName);
}

/**
 * The plan with the people reached, each with their card and days away as the one who looks may see them, and by name
 * alone whoever else a history sent names.
 */
export function withPeopleReached(plan: GanttPlan, isReached: (id: string) => boolean, looking: Looking): GanttPlan {
  const people = plan.people.filter(({ id }) => isReached(id)).map((one) => withCardSeen(one, looking));
  const days = plan.timeOff.filter(({ person }) => isReached(person));
  return withAuthorsNamed({ ...plan, people, timeOff: timeOffSeen(days, looking) }, plan.people);
}
