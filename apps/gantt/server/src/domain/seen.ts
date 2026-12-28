// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan as a person may see it: the server sends only this.
 *
 * @remarks
 * As the design system's `GanttAccess.apply` narrows it: one limited to some projects gets only their items, payments
 * and procurements (and the procurements of no project), and no receivable the chart could not place; the hours of an
 * item not seen go with it. What stays names only what the person sees: a parent, epic or invoice task not seen is
 * null, a blocked task, a blocker or a fee's payment not seen is left out of its list, a payment's history names no
 * project not seen, and of the people only those the seen records are of, and the person themselves, are there, with their days away;
 * whoever only a history sent names, by name alone (`seenPeople.ts`).
 * Without the money area no payment, procurement, rate or receivable leaves, and no invoice task: its hours, its key on
 * another task and whoever is named on invoice ones and holds nothing else sent go with it, the workspace's own people stay. Whose days
 * away leave, and how much of them: `seenTimeOff.ts`; whose card: `seenCards.ts`; how much of the public holidays: `seenHolidays.ts`; the tasks' statuses and types are everyone's; nobody's hours without the load area (`seenHours.ts`). The notes about payments name them, so they go only with the money of every
 * project, one that a tracker's project is not shown only to who sees every project, and a note about time off only with the time off area. Who renamed a project and why goes only with the
 * settings area, and to one who may rename it. The history starts with the tasks seen (today when
 * there is none); for one limited to some projects the payments are as of the last change of one they see, of no time
 * when none changed. A line of a payment's or a procurement's history that may name another project says only who and
 * when.
 *
 * A blocker the plan does not hold is named only to one who sees every project and the money area: whose it is, or
 * whether it is an invoice task, is not known here. A task left with no blocker to name does not say it had one.
 *
 * @security every plan sent - an invoice task leaves only with the money area
 */
import {
  mayNameProjects,
  peopleHolding,
  type Access,
  type GanttCost,
  type GanttPayment,
  type GanttPerson,
  type GanttPlan,
  type LogEntry,
  type PaymentLogEntry,
} from '@vikha/domain';
import { PAYMENTS_NOTE } from './placing.ts';
import { historyStartOf, paymentsChanged } from './planDates.ts';
import { withCardSeen } from './seenCards.ts';
import { withDecisionsSeen } from './seenDecisions.ts';
import { withRuledParts } from './seenFields.ts';
import { withHolidaysSeen } from './seenHolidays.ts';
import { hoursUntold } from './seenHours.ts';
import { namedOnInvoiceTasks, withoutMoney } from './seenMoney.ts';
import { toldInProjects } from './seenHistory.ts';
import { withPeopleReached } from './seenPeople.ts';
import { keyAmong, withTasks } from './seenTasks.ts';
import { LEFT_OUT_NOTE } from './taskPrefix.ts';
import { TIME_OFF_NOTE } from './timeOff.ts';

/** A plan, and what could not be read or placed while building it. */
export interface Built {
  readonly plan: GanttPlan;
  readonly notes: readonly string[];
}

/** Who looks at the plan: their access, who they are on it (null: nobody), and the ids of the workspace's own people. */
export interface Viewer {
  readonly access: Access;
  readonly person: string | null;
  readonly team: ReadonlySet<string>;
}

/** The plan narrowed to the projects the access gives. */
function inProjects(plan: GanttPlan, projects: readonly string[]): GanttPlan {
  const isSeen = (project: string | null): boolean => project !== null && projects.includes(project);
  const items = plan.items.filter((item) => isSeen(item.project));
  const keys = new Set(items.map((item) => item.key));
  const projectsSeen = plan.projects.filter((project) => isSeen(project.id));
  const payments = plan.payments?.filter((payment) => isSeen(payment.project));
  const undated = { ...plan };
  delete undated.paymentsAsOf;
  const narrowed: GanttPlan = {
    ...withTasks(undated, toldInProjects(items, isSeen)),
    projects: projectsSeen,
    ...paymentsChanged(payments ?? []),
  };
  if (payments !== undefined) narrowed.payments = payments.map((payment) => paymentAmong(payment, projects, keys));
  if (plan.costs !== undefined) {
    const paid = new Set(payments?.map(({ id }) => id));
    narrowed.costs = plan.costs
      .filter((cost) => cost.project === null || isSeen(cost.project))
      .map((cost) => costAmong(cost, projects, paid));
  }
  if (plan.unplaced !== undefined) narrowed.unplaced = [];
  return narrowed;
}

/** A line of a history its reader may not know the words of: who and when, and that there was a change. */
function untold<A extends string>({ at, by, agent, action }: LogEntry<A>, summary: string): LogEntry<A> {
  const line = { at, by, action, summary, comment: '' };
  return agent === undefined ? line : { ...line, agent };
}

/**
 * The payment's history for one seeing these projects: a change of its terms made in, from or to another project says
 * only that there was one, and offers nothing to go back to.
 */
export function historyAmong(
  { log = [], project }: Pick<GanttPayment, 'log' | 'project'>,
  projects: Access['projects'],
): PaymentLogEntry[] {
  return log.map((line, at) => {
    if (!line.action.startsWith('payment.')) return line;
    const next = log.slice(at + 1).find((later) => later.before !== undefined);
    const named = [line.before?.project ?? project, next?.before?.project ?? project];
    return named.every((one) => isProjectReached(projects, one)) ? line : untold(line, 'Payment changed');
  });
}

/** The payment naming only these tasks and, in its history, only these projects. */
export function paymentAmong(
  payment: GanttPayment,
  projects: Access['projects'],
  keys: ReadonlySet<string>,
): GanttPayment {
  const { log, ...rest } = payment;
  const named = { ...rest, epic: keyAmong(keys, payment.epic), task: keyAmong(keys, payment.task) };
  return log === undefined ? named : { ...named, log: historyAmong(payment, projects) };
}

/**
 * The procurement naming only these payments among those a fee is paid for.
 *
 * @remarks
 * A line of its history is the page's own words, which may name the project it was moved from or a payment of another
 * one, and nothing beside them says so: one who does not see every project reads of each line only who and when.
 */
export function costAmong(cost: GanttCost, projects: Access['projects'], payments: ReadonlySet<string>): GanttCost {
  const log = projects === 'all' ? cost.log : cost.log.map((line) => untold(line, 'Procurement changed'));
  const named = { ...cost, log };
  return cost.payments === undefined ? named : { ...named, payments: cost.payments.filter((id) => payments.has(id)) };
}

/** The plan without who changed what its projects are called. */
function withoutNamings(plan: GanttPlan): GanttPlan {
  const projects = plan.projects.map((project) => {
    const named = { ...project };
    delete named.log;
    return named;
  });
  return { ...plan, projects };
}

/** The plan in the projects the viewer sees, with who named them told only to one who may know. */
function placedFor(plan: GanttPlan, { access }: Viewer): GanttPlan {
  const isNamingSeen = access.areas.settings !== 'none' || mayNameProjects(access);
  const told = isNamingSeen ? plan : withoutNamings(plan);
  return access.projects === 'all' ? told : inProjects(told, access.projects);
}

/** The plan of these projects with only the records the viewer is sent, everybody still on it. */
function recordsSeen(placed: GanttPlan, { access, person }: Viewer): GanttPlan {
  const paid = access.areas.money === 'none' ? withoutMoney(placed) : placed;
  const logged = access.areas.load === 'none' ? { ...paid, worklogs: hoursUntold(paid.worklogs, person) } : paid;
  return withDecisionsSeen(logged, access);
}

/**
 * Tells whether the viewer is sent the records of the person with an id; their own they always are.
 *
 * @remarks
 * One who sees every project reaches everybody; without the money area, not somebody outside the workspace's own people
 * whom an invoice task names and no record sent is of. Whoever only a history names is not reached by it.
 */
function reacherOf(records: GanttPlan, placed: GanttPlan, { access, person, team }: Viewer): (id: string) => boolean {
  const holders = peopleHolding(records).add(person);
  const untold = access.areas.money === 'none' ? namedOnInvoiceTasks(placed) : new Set<string | null>();
  return (id) => holders.has(id) || (access.projects === 'all' && (team.has(id) || !untold.has(id)));
}

/** The plan's people whose records the viewer is sent: those they may read and change, as they may see them. */
export function peopleReached(plan: GanttPlan, viewer: Viewer): GanttPerson[] {
  const placed = placedFor(plan, viewer);
  const isReached = reacherOf(recordsSeen(placed, viewer), placed, viewer);
  return plan.people.filter(({ id }) => isReached(id)).map((one) => withCardSeen(one, viewer));
}

/** The plan as the viewer may see it. */
export function planSeen(plan: GanttPlan, viewer: Viewer): GanttPlan {
  const placed = placedFor(plan, viewer);
  const records = recordsSeen(placed, viewer);
  const peopled = withPeopleReached(records, reacherOf(records, placed, viewer), viewer);
  const historyStart = historyStartOf(peopled.items, plan.today);
  return withRuledParts(withHolidaysSeen({ ...peopled, historyStart }, viewer));
}

/** The built plan and its notes as the viewer may see them. */
export function builtSeen({ plan, notes }: Built, viewer: Viewer): Built {
  const { access } = viewer;
  const isWhole = access.projects === 'all';
  const telling = [
    { start: LEFT_OUT_NOTE, isTold: isWhole },
    { start: PAYMENTS_NOTE, isTold: isWhole && access.areas.money !== 'none' },
    { start: TIME_OFF_NOTE, isTold: access.areas.timeOff !== 'none' },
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

/** Whether one seeing these projects reaches a record of this project: one of no project only seeing every project. */
export function isProjectReached(projects: Access['projects'], project: string | null): boolean {
  return projects === 'all' || (project !== null && projects.includes(project));
}
