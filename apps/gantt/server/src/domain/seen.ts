// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan as a person may see it: the server sends only this.
 *
 * @remarks
 * As the design system's `GanttAccess.apply` narrows it: one limited to some projects gets only their items, payments
 * and procurements (and the procurements of no project), and no receivable the chart could not place; the hours of an
 * item not seen go with it. What stays names only what the person sees: a parent, epic or invoice task not seen is
 * null, a blocked task or a fee's payment not seen is left out of its list, a payment's history names no project not
 * seen, and of the people only those the seen
 * records name, and the person themselves, are there, with their days away. Without the money area no payment,
 * procurement, rate or receivable leaves; without the time off area no day away. The notes about payments name them,
 * so they go only with the money of every project, and a note about time off only with the time off area.
 *
 * @security every plan sent - a day away says why only to one who may edit time off and to the person themselves
 */
import {
  peopleNamed,
  type Access,
  type GanttCost,
  type GanttPayment,
  type GanttPlan,
  type PaymentLogEntry,
  type TimeOffEntry,
} from '@vikha/domain';
import { PAYMENTS_NOTE } from './placing.ts';
import { TIME_OFF_NOTE } from './timeOff.ts';

/** A plan, and what could not be read or placed while building it. */
export interface Built {
  readonly plan: GanttPlan;
  readonly notes: readonly string[];
}

/** Who looks at the plan: their access, and who they are on it (null: nobody). */
export interface Viewer {
  readonly access: Access;
  readonly person: string | null;
}

/** The plan's tasks as they name one another among these keys alone. */
function linkedAmong(items: GanttPlan['items'], keys: ReadonlySet<string>): GanttPlan['items'] {
  return items.map((item) => ({
    ...item,
    parent: keyAmong(keys, item.parent),
    epic: keyAmong(keys, item.epic),
    blocks: item.blocks.filter((key) => keys.has(key)),
  }));
}

/** The task's key when it is among these; null when it is not, or there is none. */
function keyAmong(keys: ReadonlySet<string>, key: string | null): string | null {
  return key !== null && keys.has(key) ? key : null;
}

/** The plan narrowed to the projects the access gives. */
function inProjects(plan: GanttPlan, projects: readonly string[]): GanttPlan {
  const isSeen = (project: string | null): boolean => project !== null && projects.includes(project);
  const items = plan.items.filter((item) => isSeen(item.project));
  const keys = new Set(items.map((item) => item.key));
  const narrowed: GanttPlan = {
    ...plan,
    projects: plan.projects.filter((project) => isSeen(project.id)),
    items: linkedAmong(items, keys),
    worklogs: plan.worklogs.filter((worklog) => keys.has(worklog.key)),
  };
  const payments = plan.payments?.filter((payment) => isSeen(payment.project));
  if (payments !== undefined) narrowed.payments = payments.map((payment) => paymentAmong(payment, projects, keys));
  if (plan.costs !== undefined) {
    const paid = new Set(payments?.map(({ id }) => id));
    narrowed.costs = plan.costs
      .filter((cost) => cost.project === null || isSeen(cost.project))
      .map((cost) => costAmong(cost, paid));
  }
  if (plan.unplaced !== undefined) narrowed.unplaced = [];
  return narrowed;
}

/**
 * The payment's history for one seeing these projects: a change of its terms made in, from or to another project says
 * only that there was one, and offers nothing to go back to.
 */
function historyAmong({ log = [], project }: GanttPayment, projects: Access['projects']): PaymentLogEntry[] {
  return log.map((line, at) => {
    if (!line.action.startsWith('payment.')) return line;
    const { before, ...entry } = line;
    const next = log.slice(at + 1).find((later) => later.before !== undefined);
    const named = [before?.project ?? project, next?.before?.project ?? project];
    return named.every((one) => isProjectReached(projects, one)) ? line : { ...entry, summary: 'Payment changed' };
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

/** The procurement naming only these payments among those a fee is paid for. */
export function costAmong(cost: GanttCost, payments: ReadonlySet<string>): GanttCost {
  return cost.payments === undefined ? cost : { ...cost, payments: cost.payments.filter((id) => payments.has(id)) };
}

/** The plan with only the people its records name, and this person, each with their days away. */
function withPeopleNamed(plan: GanttPlan, person: string | null): GanttPlan {
  const named = peopleNamed(plan).add(person);
  return {
    ...plan,
    people: plan.people.filter(({ id }) => named.has(id)),
    timeOff: plan.timeOff.filter((away) => named.has(away.person)),
  };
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

/** The plan without its money. */
function withoutMoney(plan: GanttPlan): GanttPlan {
  const seen = { ...plan };
  delete seen.payments;
  delete seen.costs;
  delete seen.unplaced;
  delete seen.finance;
  delete seen.paymentsAsOf;
  return seen;
}

/** The plan as the viewer may see it. */
export function planSeen(plan: GanttPlan, viewer: Viewer): GanttPlan {
  const { projects, areas } = viewer.access;
  const placed = projects === 'all' ? plan : inProjects(plan, projects);
  const paid = areas.money === 'none' ? withoutMoney(placed) : placed;
  const peopled = projects === 'all' ? paid : withPeopleNamed(paid, viewer.person);
  return { ...peopled, timeOff: daysSeen(peopled.timeOff, viewer) };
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
