// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The money of a plan as one person may see it: the payments and the procurements of the projects where each is open.
 *
 * @remarks
 * Whether a project is paid is not a sum: each whose payments are closed says it in a word, or the page would call it
 * unpaid. Of a payment a milestone's acceptance releases, who sees the acceptance alone is told the day (`payDays.ts`).
 * A record of no project goes to who sees such records on every project. With neither kind open anywhere the
 * plan has no money in it at all: that is no empty list.
 *
 * A referral fee is a procurement of each payment it is paid for, so it goes only where the procurements of all their
 * projects are open: its sum would tell of the others.
 *
 * @security one without the payments of a project - an invoice task goes with its hours, its key on another task and its
 *   place in the project's team
 */
import {
  peopleHolding,
  type GanttCost,
  type GanttPayment,
  type GanttPlan,
  type LogEntry,
  type PaymentLogEntry,
  type ProjectsSeen,
} from '@vikha/domain';
import { payDaysSeen } from './payDays.ts';
import { paymentsChanged } from './planDates.ts';
import { financeSeen } from './planningRates.ts';
import { without } from './recording.ts';
import type { Rights } from './rights.ts';
import { isEveryTaskWhole } from './seenItems.ts';
import { keyAmong, withTasks } from './seenTasks.ts';

/** A line of a history its reader may not know the words of: who and when, and that there was a change. */
function untold<A extends string>({ at, by, agent, action }: LogEntry<A>, summary: string): LogEntry<A> {
  const line = { at, by, action, summary, comment: '', closed: true as const };
  return agent === undefined ? line : { ...line, agent };
}

/** Whether these projects hold the one a record stands on; one of no project stands on every one. */
function isAmong(projects: ProjectsSeen, project: string | null): boolean {
  return projects === 'all' || (project !== null && projects.includes(project));
}

/**
 * The payment's history for one seeing the payments of these projects: a change of its terms made in, from or to
 * another says only that there was one, and offers nothing to go back to.
 */
export function historyAmong(
  { log = [], project = null }: Pick<GanttPayment, 'log'> & { readonly project?: string | null },
  projects: ProjectsSeen,
): PaymentLogEntry[] {
  return log.map((line, at) => {
    if (!line.action.startsWith('payment.')) return line;
    const next = log.slice(at + 1).find((later) => later.before?.project !== undefined);
    const named = [line.before?.project ?? project, next?.before?.project ?? project];
    return named.every((one) => isAmong(projects, one)) ? line : untold(line, 'Payment changed');
  });
}

/** The payment naming only these tasks and, in its history, only these projects. */
export function paymentAmong(payment: GanttPayment, projects: ProjectsSeen, keys: ReadonlySet<string>): GanttPayment {
  const { log, ...rest } = payment;
  const named = { ...rest, epic: keyAmong(keys, payment.epic), task: keyAmong(keys, payment.task) };
  return log === undefined ? named : { ...named, log: historyAmong(payment, projects) };
}

/** Whose procurements somebody sees: of these projects, and whether they see every payment there is. */
interface CostSight {
  readonly projects: ProjectsSeen;
  readonly isEveryPaid: boolean;
}

/** What one with these rights sees of the procurements. */
export function costSightOf(rights: Rights): CostSight {
  return { projects: rights.projects('costs', 'see'), isEveryPaid: rights.projects('payments', 'see') === 'all' };
}

/**
 * The procurement naming only these payments among those a fee is paid for.
 *
 * @remarks
 * A line of its history is the page's own words, which may name the project it was moved from or a payment of another
 * one, and nothing beside them says so: one who does not see the procurements of every project reads of each line only
 * who and when. A change may be of the payments a fee is paid for and holds no ids of them, nor whether the procurement
 * was a fee then, so one who does not see every payment reads of any change only that there was one.
 */
export function costAmong(
  cost: GanttCost,
  { projects, isEveryPaid }: CostSight,
  payments: ReadonlySet<string>,
): GanttCost {
  const isTold = ({ action }: GanttCost['log'][number]): boolean =>
    projects === 'all' && (isEveryPaid || action !== 'cost.edit');
  const log = cost.log.map((line) => (isTold(line) ? line : untold(line, 'Procurement changed')));
  const named = { ...cost, log };
  return cost.payments === undefined ? named : { ...named, payments: cost.payments.filter((id) => payments.has(id)) };
}

/** The project each payment of the plan is of, by its id; null for one of none. */
function projectsPaid({ payments = [], unplaced = [] }: GanttPlan): ReadonlyMap<string, string | null> {
  return new Map([...payments, ...unplaced].map(({ id, project }) => [id, project ?? null]));
}

/** The projects a procurement stands on: its own, and those of the payments a fee is paid for; null for none. */
export function placesOfCost(
  { project, payments = [] }: Pick<GanttCost, 'project' | 'payments'>,
  paid: ReadonlyMap<string, string | null>,
): (string | null)[] {
  const placeOf = (id: string): string | null => {
    const place = paid.get(id);
    return place === undefined ? project : place;
  };
  return [project, ...payments.map(placeOf)];
}

/** The payments naming only these tasks and projects, where the plan holds any. */
function paymentsAmong(
  payments: GanttPlan['payments'],
  projects: ProjectsSeen,
  keys: ReadonlySet<string>,
): Pick<GanttPlan, 'payments'> {
  return payments === undefined ? {} : { payments: payments.map((payment) => paymentAmong(payment, projects, keys)) };
}

/** The plan's payments, those the chart could not place among them, that somebody sees. */
function withPaymentsSeen(plan: GanttPlan, rights: Rights): GanttPlan {
  if (isEveryTaskWhole(rights)) return plan;
  const projects = rights.projects('payments', 'see');
  const keys = new Set(plan.items.map(({ key }) => key));
  if (projects === 'all') return { ...plan, ...paymentsAmong(plan.payments, projects, keys) };
  const { payments, unplaced, ...rest } = plan;
  delete rest.paymentsAsOf;
  if (!rights.may('payments', 'see')) return rest;
  const seen = payments?.filter(({ project }) => isAmong(projects, project));
  const waiting = unplaced?.filter(({ project }) => isAmong(projects, project ?? null));
  return {
    ...rest,
    ...paymentsChanged(seen ?? []),
    ...paymentsAmong(seen, projects, keys),
    ...(waiting && { unplaced: waiting.map((one) => (one.log ? { ...one, log: historyAmong(one, projects) } : one)) }),
  };
}

/** The plan's procurements that somebody sees, a fee naming only the payments they are sent. */
function costsSeen(plan: GanttPlan, rights: Rights): GanttCost[] | undefined {
  if (!rights.may('costs', 'see')) return undefined;
  const paid = projectsPaid(plan);
  const sight = costSightOf(rights);
  const told = new Set([...paid].filter(([, project]) => rights.may('payments', 'see', project)).map(([id]) => id));
  return plan.costs
    ?.filter((cost) => placesOfCost(cost, paid).every((project) => rights.may('costs', 'see', project)))
    .map((cost) => costAmong(cost, sight, told));
}

/** The projects with a payment that is not taken out, its day agreed or not. */
function projectsBilled({ payments = [], unplaced = [] }: GanttPlan): ReadonlySet<string | undefined> {
  const standing = [...payments, ...unplaced].filter(({ out = null }) => out === null);
  return new Set(standing.map(({ project }) => project));
}

/** The plan's projects, each whose payments are closed saying whether any is there, its team without who only bills. */
function projectsTold(plan: GanttPlan, rights: Rights): GanttPlan['projects'] {
  const { projects, items } = plan;
  const billed = projectsBilled(plan);
  const working = items.filter(({ invoice }) => invoice !== true);
  return projects.map((project) => {
    const { id, team } = project;
    if (rights.may('payments', 'see', id)) return project;
    const isAtWork = (person: string): boolean =>
      working.some((item) => item.project === id && item.assignee === person);
    return { ...project, team: team.filter(isAtWork), paid: billed.has(id) };
  });
}

/** The plan, its tasks those somebody sees already, with only the money of `whole` that is open to them. */
export function withMoneySeen(plan: GanttPlan, whole: GanttPlan, rights: Rights): GanttPlan {
  const { finance, ...rest } = without(withPaymentsSeen(plan, rights), ['costs', 'payDays']);
  const costs = costsSeen(whole, rights);
  const isMoneySeen = rights.may('payments', 'see') || rights.may('costs', 'see');
  const sent = {
    ...rest,
    ...payDaysSeen(whole, new Set(plan.items.map(({ key }) => key)), rights),
    ...(costs && { costs }),
  };
  return {
    ...sent,
    projects: projectsTold(whole, rights).filter(({ id }) => rights.sees(id)),
    ...(isMoneySeen && finance && { finance: financeSeen(finance, sent) }),
  };
}

/** Whoever the projects whose payments are closed have in their teams, and whoever their invoice tasks, those tasks' hours and histories name. */
export function namedOnInvoiceTasks(plan: GanttPlan, rights: Rights): Set<string | null> {
  const isShut = (project: string | null): boolean => !rights.may('payments', 'see', project);
  const invoiced = plan.items.filter((item) => item.invoice === true && isShut(item.project));
  const movers = invoiced.flatMap(({ history }) => history.map(({ by }) => by));
  const projects = plan.projects.filter(({ id }) => isShut(id));
  return new Set([...peopleHolding({ ...withTasks(plan, invoiced), projects, costs: [] }), ...movers]);
}
