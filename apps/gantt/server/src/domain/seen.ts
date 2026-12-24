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
 * project not seen, and of the people only those the seen records name, and the person themselves, are there, with their days away.
 * Without the money area no payment, procurement, rate or receivable leaves, and no invoice task: its hours, its key on
 * another task and whoever the tasks name on invoice ones alone go with it, the workspace's own people stay. Without
 * the time off area no day away leaves, and without the load area nobody's hours (`seenHours.ts`). The notes about payments name them, so they go only with the money of every
 * project, and a note about time off only with the time off area. Who renamed a project and why goes only with the
 * settings area, and to one who may rename it. The history starts with the tasks seen (today when
 * there is none); for one limited to some projects the payments are as of the last change of one they see, of no time
 * when none changed. A line of a payment's or a procurement's history that may name another project says only who and
 * when.
 *
 * A blocker the plan does not hold is named only to one who sees every project and the money area: whose it is, or
 * whether it is an invoice task, is not known here. A task left with no blocker to name does not say it had one.
 *
 * @security every plan sent - an invoice task leaves only with the money area; a day away says why only to one who
 * may edit time off and to the person themselves
 */
import {
  mayNameProjects,
  peopleNamed,
  type Access,
  type GanttCost,
  type GanttPayment,
  type GanttPlan,
  type LogEntry,
  type PaymentLogEntry,
  type TimeOffEntry,
} from '@vikha/domain';
import { PAYMENTS_NOTE } from './placing.ts';
import { historyStartOf, paymentsChanged } from './planDates.ts';
import { withDecisionsSeen } from './seenDecisions.ts';
import { withRuledParts } from './seenFields.ts';
import { hoursUntold } from './seenHours.ts';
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

/** The plan's tasks as they name one another among these keys alone. */
function linkedAmong(items: GanttPlan['items'], keys: ReadonlySet<string>): GanttPlan['items'] {
  return items.map(({ blockedBy, ...item }) => {
    const blockers = blockedBy?.filter((key) => keys.has(key)) ?? [];
    return {
      ...item,
      parent: keyAmong(keys, item.parent),
      epic: keyAmong(keys, item.epic),
      blocks: item.blocks.filter((key) => keys.has(key)),
      ...(blockers.length === 0 ? {} : { blockedBy: blockers }),
    };
  });
}

/** The task's key when it is among these; null when it is not, or there is none. */
function keyAmong(keys: ReadonlySet<string>, key: string | null): string | null {
  return key !== null && keys.has(key) ? key : null;
}

/** The plan with these of its tasks alone: the hours on them, and only one another's keys on them. */
function withTasks(plan: GanttPlan, items: GanttPlan['items']): GanttPlan {
  const keys = new Set(items.map((item) => item.key));
  const worklogs = plan.worklogs.filter((worklog) => keys.has(worklog.key));
  return { ...plan, items: linkedAmong(items, keys), worklogs };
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
    ...withTasks(undated, items),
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
function untold<A extends string>({ at, by, action }: LogEntry<A>, summary: string): LogEntry<A> {
  return { at, by, action, summary, comment: '' };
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

/** The plan with only these of its people, each with their days away. */
function withPeople(plan: GanttPlan, isKept: (id: string) => boolean): GanttPlan {
  return {
    ...plan,
    people: plan.people.filter(({ id }) => isKept(id)),
    timeOff: plan.timeOff.filter((away) => isKept(away.person)),
  };
}

/** The plan with only the people its records name, and this person. */
function withPeopleNamed(plan: GanttPlan, person: string | null): GanttPlan {
  const named = peopleNamed(plan).add(person);
  return withPeople(plan, (id) => named.has(id));
}

/** The plan without its invoice tasks, each project's team those its other tasks are assigned to. */
function withoutInvoiceTasks(plan: GanttPlan, { person, team }: Viewer): GanttPlan {
  const items = plan.items.filter((item) => item.invoice !== true);
  const isAssigned = (project: string, id: string): boolean =>
    items.some((item) => item.project === project && item.assignee === id);
  const projects = plan.projects.map((project) => ({
    ...project,
    team: project.team.filter((id) => isAssigned(project.id, id)),
  }));
  const left = { ...withTasks(plan, items), projects };
  const [before, after] = [peopleNamed(plan), peopleNamed(left).add(person)];
  return withPeople(left, (id) => team.has(id) || after.has(id) || !before.has(id));
}

/** Whether the viewer may know why this person is away: one who may edit time off, and the person themselves. */
export function isReasonSeen({ access, person }: Viewer, away: string): boolean {
  return access.areas.timeOff === 'edit' || person === away;
}

/** The days away the viewer may see, each saying why only to one who may know it. */
function daysSeen(days: readonly TimeOffEntry[], viewer: Viewer): TimeOffEntry[] {
  if (viewer.access.areas.timeOff === 'none') return [];
  return days.map((away) => (isReasonSeen(viewer, away.person) ? away : { ...away, note: '' }));
}

/** The plan without its money, the invoice tasks included. */
function withoutMoney(plan: GanttPlan, viewer: Viewer): GanttPlan {
  const seen = { ...plan };
  delete seen.payments;
  delete seen.costs;
  delete seen.unplaced;
  delete seen.finance;
  delete seen.paymentsAsOf;
  return withoutInvoiceTasks(seen, viewer);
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

/** The plan as the viewer may see it. */
export function planSeen(plan: GanttPlan, viewer: Viewer): GanttPlan {
  const { projects, areas } = viewer.access;
  const isNamingSeen = areas.settings !== 'none' || mayNameProjects(viewer.access);
  const told = isNamingSeen ? plan : withoutNamings(plan);
  const placed = projects === 'all' ? told : inProjects(told, projects);
  const paid = areas.money === 'none' ? withoutMoney(placed, viewer) : placed;
  const logged = areas.load === 'none' ? { ...paid, worklogs: hoursUntold(paid.worklogs, viewer.person) } : paid;
  const decided = withDecisionsSeen(logged, viewer.access);
  const peopled = projects === 'all' ? decided : withPeopleNamed(decided, viewer.person);
  const historyStart = historyStartOf(peopled.items, plan.today);
  return withRuledParts({ ...peopled, historyStart, timeOff: daysSeen(peopled.timeOff, viewer) });
}

/** The built plan and its notes as the viewer may see them. */
export function builtSeen({ plan, notes }: Built, viewer: Viewer): Built {
  const { access } = viewer;
  const isMoneySeen = access.projects === 'all' && access.areas.money !== 'none';
  const isTimeOffSeen = access.areas.timeOff !== 'none';
  const told = isMoneySeen ? notes : notes.filter((note) => !note.startsWith(PAYMENTS_NOTE));
  const seen = isTimeOffSeen ? told : told.filter((note) => !note.startsWith(TIME_OFF_NOTE));
  return { plan: planSeen(plan, viewer), notes: seen };
}

/** A procurement whose project its person may not see: refused, from the page and from an agent alike. */
export class OutOfReachError extends Error {
  /** The refusal, said the same way to the page and to an agent. */
  constructor() {
    super("This procurement's project is not one its person may see");
  }
}

/** Whether one seeing these projects reaches a record of this project: one of no project only seeing every project. */
export function isProjectReached(projects: Access['projects'], project: string | null): boolean {
  return projects === 'all' || (project !== null && projects.includes(project));
}
