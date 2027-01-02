// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan as a person may see it: the server sends only this.
 *
 * @remarks
 * Each part goes by its own kind of data, on each project by itself, as the design system's `GanttReach.plan` cuts it:
 * the projects somebody has a role on or reaches by a role for all of them; the tasks (`seenItems.ts`); the payments and
 * the procurements (`seenMoney.ts`); the hours by the load of whoever logged them (`seenHours.ts`); a person's card
 * (`seenCards.ts`), days away (`seenTimeOff.ts`) and the public holidays (`seenHolidays.ts`); what was decided about the
 * problems (`seenDecisions.ts`). The tasks' statuses and types are everyone's, their priorities the workspace's own
 * people's (`seenPriorities.ts`).
 *
 * What stays names only what the person sees: a parent, epic or invoice task not seen is null, a blocked task, a blocker
 * or a fee's payment not seen is left out of its list, a history names no project not seen, and of the people only those
 * the seen records are of or whose own are open to the person, and the person themselves, are there; whoever only a history sent names, by name alone
 * (`seenPeople.ts`). Notes that tell of what is on every project go to who sees it on every one. The history starts with
 * the tasks seen (today when there is none); the payments are as of the last change of one seen.
 *
 * A blocker the plan does not hold is named only to one who is sent every task whole: whose it is, or whether it is an
 * invoice task, is not known here. A task left with no blocker to name does not say it had one. What its links say to each
 * reader, such a blocker's among them, is `seenLinks.ts`.
 *
 * @security every plan sent - a kind of data that is closed on a project leaves nothing of itself there
 */
import { peopleHolding, type GanttPerson, type GanttPlan, type TaskPlaces } from '@vikha/domain';
import { mayName } from './naming.ts';
import { PAYMENTS_NOTE } from './placing.ts';
import { historyStartOf } from './planDates.ts';
import type { Rights } from './rights.ts';
import { isPersonOpen, withCardSeen } from './seenCards.ts';
import { withDecisionsSeen } from './seenDecisions.ts';
import { withRuledParts } from './seenFields.ts';
import { withHolidaysSeen } from './seenHolidays.ts';
import { hoursUntold } from './seenHours.ts';
import { withItemsSeen } from './seenItems.ts';
import { namedOnInvoiceTasks, withMoneySeen } from './seenMoney.ts';
import { without } from './recording.ts';
import { withPeopleReached } from './seenPeople.ts';
import { withPrioritiesSeen } from './seenPriorities.ts';
import { LEFT_OUT_NOTE } from './taskPrefix.ts';
import { TIME_OFF_NOTE } from './timeOff.ts';

/** A plan, and what could not be read or placed while building it. */
export interface Built {
  readonly plan: GanttPlan;
  readonly notes: readonly string[];
}

/** Who looks at the plan: their rights, and the ids of the workspace's own people. */
export interface Viewer {
  readonly rights: Rights;
  readonly team: ReadonlySet<string>;
  /** Where the tasks stand that hours were logged on, when the plan was already cut of some of them. */
  readonly places?: TaskPlaces;
}

/** The plan without who changed what its projects are called, but for one who may know. */
function withNamingsSeen(plan: GanttPlan, rights: Rights): GanttPlan {
  const isTold = (id: string): boolean => rights.may('settings', 'see') || mayName(rights, id);
  return {
    ...plan,
    projects: plan.projects.map((project) => (isTold(project.id) ? project : without(project, ['log']))),
  };
}

/** The plan with only the records somebody is sent, everybody still on it. */
function recordsSeen(plan: GanttPlan, { rights, places }: Viewer): GanttPlan {
  const placed = withMoneySeen(withItemsSeen(plan, rights, places), plan, rights);
  const logged = { ...placed, worklogs: hoursUntold(placed.worklogs, rights) };
  return withPrioritiesSeen(withDecisionsSeen(withNamingsSeen(logged, rights), rights), rights);
}

/**
 * Tells whether the viewer is sent the records of the person with an id; their own they always are.
 *
 * @remarks
 * One who sees every project reaches everybody, any other whoever's card, load or time off is open to them; where a
 * project's payments are closed to them, not somebody outside the workspace's own people whom an invoice task names and
 * no record sent is of. Rights kept to one project reach the people of its records alone. Whoever only a history names
 * is not reached by it.
 */
function reacherOf(records: GanttPlan, plan: GanttPlan, { rights, team }: Viewer): (id: string) => boolean {
  const holders = peopleHolding(records).add(rights.person);
  const untold = namedOnInvoiceTasks(plan, rights);
  const isOpen = (id: string): boolean => rights.seen === 'all' || (!rights.isKeptWithin && isPersonOpen(rights, id));
  return (id) => holders.has(id) || (isOpen(id) && (team.has(id) || !untold.has(id)));
}

/** The plan's people whose records the viewer is sent: those they may read and change, as they may see them. */
export function peopleReached(plan: GanttPlan, viewer: Viewer): GanttPerson[] {
  const { rights } = viewer;
  const isReached = reacherOf(recordsSeen(plan, viewer), plan, viewer);
  return plan.people.filter(({ id }) => isReached(id)).map((one) => withCardSeen(one, rights));
}

/** Whether the viewer is sent the records of this person of the plan. */
export function isPersonReached(plan: GanttPlan, viewer: Viewer, person: string): boolean {
  return peopleReached(plan, viewer).some(({ id }) => id === person);
}

/** The plan as the viewer may see it. */
export function planSeen(plan: GanttPlan, viewer: Viewer): GanttPlan {
  const { rights } = viewer;
  const records = recordsSeen(plan, viewer);
  const peopled = withPeopleReached(records, reacherOf(records, plan, viewer), rights);
  const historyStart = historyStartOf(peopled.items, plan.today);
  return withRuledParts(withHolidaysSeen({ ...peopled, historyStart }, rights));
}

/** The built plan and its notes as the viewer may see them. */
export function builtSeen({ plan, notes }: Built, viewer: Viewer): Built {
  const { rights } = viewer;
  const telling = [
    { start: LEFT_OUT_NOTE, isTold: rights.sees(null) },
    { start: PAYMENTS_NOTE, isTold: rights.sees(null) && rights.may('payments', 'see', null) },
    { start: TIME_OFF_NOTE, isTold: rights.mayFor('timeOff', 'see', null) },
  ];
  const seen = notes.filter((note) => telling.every(({ start, isTold }) => isTold || !note.startsWith(start)));
  return { plan: planSeen(plan, viewer), notes: seen };
}

/** A change of what stands on a project its person may not see, or on no single one: the page and an agent are refused. */
export class OutOfReachError extends Error {
  /** The refusal, said the same way to the page and to an agent: what only a person who sees every project does. */
  constructor(does: string) {
    super(`Only a person who sees every project ${does}`);
  }
}
