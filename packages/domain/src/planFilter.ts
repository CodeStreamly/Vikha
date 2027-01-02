// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A plan filtered by project, person, task, period, status and due day, with how much was left out.
 *
 * @remarks
 * A record is kept when it meets every filter given; within one filter any of its values will do. One that has
 * nothing a filter asks about never meets it: a payment has no person and no status, a task without dates is in no
 * period. A task is judged by itself, so a parent does not come with its children, nor they with it, nor a task with
 * those it is linked to: a link goes with either of its tasks.
 *
 * A period includes both its days, and either end may be open. A record is in it when any of its days are: a task
 * from its start to its due day (the one it has, when it has one), a payment on the day it is expected and each day
 * money came, a procurement on its day when paid once, else from its first day to its last or on without end. A task
 * is overdue by the rule the page and the problems share (`isOverdue`): one with no due day of its own goes by its
 * milestone's, found in the whole plan, so the milestone need not be kept with it.
 *
 * What only describes the records follows them: the projects asked for or holding a kept record, the hours logged on
 * the kept tasks (all of them, whatever the period), what was said of those tasks, what was decided about the problems of
 * those projects or of the whole workspace, the days away, in the period, of those asked for or holding a kept task,
 * and everybody the answer names; whoever only a history in it names comes without their own card. Hours whose task the
 * plan does not hold are kept where projects alone are asked for, by the project the task stands on. It reads only the
 * plan it is given and where those tasks stand, so over a plan already narrowed to a person's rights neither the
 * records nor the counts tell of anything beyond them.
 */
import { isOverdue } from './overdue.ts';
import { expectedDue } from './paymentDue.ts';
import { peopleHolding, withAuthors } from './peopleNamed.ts';
import type { GanttCost } from './cost.ts';
import type { GanttItem, GanttPayment, GanttPerson, GanttPlan, IsoDate, TaskStatus, UnplacedPayment } from './plan.ts';
import { itemByKey } from './planFacts.ts';
import { linksAmong } from './planLinks.ts';
import type { TaskPlaces } from './taskPlaces.ts';
import type { PayDay } from './unsettled.ts';

/** What to keep of a plan: projects and people by id, a task by key; a filter left out, or `overdue` false, keeps all. */
export interface PlanFilter {
  readonly projects?: readonly string[] | undefined;
  readonly people?: readonly string[] | undefined;
  readonly task?: string | undefined;
  readonly from?: IsoDate | undefined;
  readonly to?: IsoDate | undefined;
  readonly statuses?: readonly TaskStatus[] | undefined;
  readonly overdue?: boolean | undefined;
  /** Due earlier than this day, whatever the status. */
  readonly dueBefore?: IsoDate | undefined;
}

/** How many records the filter left out, of those the plan holds; no count of a part the plan does not hold. */
export interface LeftOut {
  readonly items: number;
  readonly payments?: number;
  readonly unplaced?: number;
  readonly payDays?: number;
  readonly costs?: number;
  /** Of the problems found in the whole plan (`keptProblems`). */
  readonly problems?: number;
}

/** A plan with only what the filter keeps, and how much it left out. */
interface FilteredPlan {
  readonly plan: GanttPlan;
  readonly leftOut: LeftOut;
}

/** A first and a last day, both included; no last day is without end. */
type Span = readonly [IsoDate, IsoDate | null];

/** What a filter asks a record: its project, its person, its days, and the task it is. */
interface Facts {
  readonly project: string | null;
  readonly person: string | null;
  readonly days: readonly Span[];
  readonly item: GanttItem | null;
}

/** Whether the value is one of those wanted; every value is when none are named. */
function isWanted(wanted: readonly string[] | undefined, value: string | null): boolean {
  return wanted?.some((one) => one === value) ?? true;
}

/** Whether any of the days fall in the filter's period; any record does when it names none. */
function isInPeriod({ from, to }: PlanFilter, days: readonly Span[]): boolean {
  if (from === undefined && to === undefined) return true;
  return days.some(
    ([first, last]) => (to === undefined || first <= to) && (from === undefined || last === null || last >= from),
  );
}

/** The tasks a filter is asked among, and the day it is asked on. */
type Asked = Pick<GanttPlan, 'items' | 'today'>;

/** What the filter asks only of a task; a record that is none fails each. */
function tasksAsked(filter: PlanFilter, { items, today }: Asked): ((item: GanttItem) => boolean)[] {
  const { task, statuses, dueBefore } = filter;
  const itemOf = itemByKey(items);
  return [
    ...(task === undefined ? [] : [(item: GanttItem) => item.key === task]),
    ...(statuses === undefined ? [] : [(item: GanttItem) => statuses.includes(item.status)]),
    ...(filter.overdue === true ? [(item: GanttItem) => isOverdue(item, today, itemOf)] : []),
    ...(dueBefore === undefined ? [] : [(item: GanttItem) => item.due !== null && item.due < dueBefore]),
  ];
}

/** These days, each on its own, without the ones not known. */
function eachDay(days: readonly (IsoDate | null)[]): Span[] {
  return days.flatMap((day): Span[] => (day === null ? [] : [[day, day]]));
}

/** A task's days: its start, its due day, and the span between them; none without a date. */
function itemDays({ start, due }: GanttItem): Span[] {
  const between: Span[] = start === null || due === null ? [] : [[start, due]];
  return [...between, ...eachDay([start, due])];
}

/** What a filter asks the hours of a task the plan does not hold: where the task stands, and nothing else is known. */
function ofHidden(project: string | null): Facts {
  return { project, person: null, days: [], item: null };
}

/** What a filter asks a task. */
function ofItem(item: GanttItem): Facts {
  return { project: item.project, person: item.assignee, days: itemDays(item), item };
}

/** What a filter asks a payment, or one told by its day alone, its milestone found among these tasks. */
function ofPayment(payment: GanttPayment | PayDay, items: readonly GanttItem[]): Facts {
  const days = eachDay([expectedDue(items, payment).day, ...payment.received.map(({ date }) => date)]);
  return { project: payment.project, person: null, days, item: null };
}

/** What a filter asks a receivable the chart could not place: its own project, where the plan holds that one. */
function ofUnplaced({ project, dueByContract, received }: UnplacedPayment): Facts {
  return {
    project: project ?? null,
    person: null,
    days: eachDay([dueByContract, ...received.map(({ date }) => date)]),
    item: null,
  };
}

/** What a filter asks a procurement; its person is its owner. */
function ofCost({ project, owner, billing, from, to }: GanttCost): Facts {
  return { project, person: owner, days: [[from, billing === 'once' ? from : to]], item: null };
}

/** The hours the test keeps: those of the tasks kept, and those of a task the plan does not hold by where it stands. */
function hoursKept(
  { items, worklogs }: GanttPlan,
  isKept: (facts: Facts) => boolean,
  places: TaskPlaces,
): GanttPlan['worklogs'] {
  const byKey = new Map(items.map((item) => [item.key, ofItem(item)]));
  return worklogs.filter(({ key }) => isKept(byKey.get(key) ?? ofHidden(places.get(key) ?? null)));
}

/** The plan's records the test keeps, each part only where the plan holds it. */
function recordsKept(plan: GanttPlan, isKept: (facts: Facts) => boolean, places: TaskPlaces): GanttPlan {
  const items = plan.items.filter((item) => isKept(ofItem(item)));
  const keys = new Set(items.map(({ key }) => key));
  const kept: GanttPlan = { ...plan, items, links: linksAmong(plan, keys), worklogs: hoursKept(plan, isKept, places) };
  if (plan.payments) kept.payments = plan.payments.filter((payment) => isKept(ofPayment(payment, plan.items)));
  if (plan.payDays) kept.payDays = plan.payDays.filter((payment) => isKept(ofPayment(payment, plan.items)));
  if (plan.unplaced) kept.unplaced = plan.unplaced.filter((payment) => isKept(ofUnplaced(payment)));
  if (plan.costs) kept.costs = plan.costs.filter((cost) => isKept(ofCost(cost)));
  if (plan.marks) kept.marks = Object.fromEntries(Object.entries(plan.marks).filter(([key]) => keys.has(key)));
  return kept;
}

/** What was decided about the problems of these projects, or of the whole workspace, where the plan holds it. */
function decidedIn({ checks, dismissed, projects }: GanttPlan): Pick<GanttPlan, 'checks' | 'dismissed'> {
  const ids = new Set<string | null>([null, ...projects.map(({ id }) => id)]);
  return {
    ...(checks === undefined ? {} : { checks: checks.filter(({ project }) => ids.has(project)) }),
    ...(dismissed === undefined ? {} : { dismissed: dismissed.filter(({ project }) => ids.has(project)) }),
  };
}

/**
 * The person as the author of a history: without their card, whose own history names others.
 *
 * @remarks
 * Not marked `nameOnly`: a filter leaves out what was not asked for, and the one asking may still read and change it.
 * Whoever the plan already marks stays marked.
 */
function asAuthor(person: GanttPerson): GanttPerson {
  const author = { ...person };
  delete author.card;
  return author;
}

/** The kept records with the projects, their decisions, the people and the days away that describe them. */
function described(plan: GanttPlan, filter: PlanFilter): GanttPlan {
  const paid = [...(plan.payments ?? []), ...(plan.payDays ?? [])];
  const records = [...plan.items, ...paid, ...(plan.costs ?? [])];
  const holding = new Set(records.map(({ project }) => project));
  const isAsked = (asked: readonly string[] | undefined, id: string): boolean => asked?.includes(id) === true;
  const projects = plan.projects.filter(({ id }) => isAsked(filter.projects, id) || holding.has(id));
  const decided = decidedIn({ ...plan, projects });
  const working = new Set(plan.items.map(({ assignee }) => assignee));
  const timeOff = plan.timeOff.filter(
    ({ person, from, to }) =>
      (isAsked(filter.people, person) || working.has(person)) && isInPeriod(filter, [[from, to]]),
  );
  const kept = { ...plan, ...decided, projects, timeOff };
  const holders = peopleHolding(kept);
  const people = plan.people.filter(({ id }) => isAsked(filter.people, id) || holders.has(id));
  return withAuthors({ ...kept, people }, plan.people, asAuthor);
}

/** How many records are gone from each part the plan holds. */
function leftOutOf(plan: GanttPlan, kept: GanttPlan): LeftOut {
  const gone = (part: 'payments' | 'unplaced' | 'payDays' | 'costs'): Partial<LeftOut> => {
    const [held, left] = [plan[part], kept[part]];
    return held === undefined || left === undefined ? {} : { [part]: held.length - left.length };
  };
  const money = { ...gone('payments'), ...gone('unplaced'), ...gone('payDays'), ...gone('costs') };
  return { items: plan.items.length - kept.items.length, ...money };
}

/** Whether the filter asks for anything less than the whole plan. */
export function isFiltering(filter: PlanFilter): boolean {
  return Object.values({ ...filter }).some((asked) => asked !== undefined && asked !== false);
}

/** Whether the filter keeps a record, asked among these tasks on this day. */
export function keeperOf(filter: PlanFilter, among: Asked): (facts: Facts) => boolean {
  const asked = tasksAsked(filter, among);
  return ({ project, person, days, item }) => {
    const isTaskKept = asked.every((isMet) => item !== null && isMet(item));
    return (
      isWanted(filter.projects, project) && isWanted(filter.people, person) && isInPeriod(filter, days) && isTaskKept
    );
  };
}

/** What a filter is asked by: the day, and where the tasks stand that hours were logged on. */
interface FilteredBy {
  readonly today: IsoDate;
  readonly places: TaskPlaces;
}

/** The plan with only what the filter keeps on this day, and how much was left out. */
export function filterPlan(plan: GanttPlan, filter: PlanFilter, { today, places }: FilteredBy): FilteredPlan {
  const kept = recordsKept(plan, keeperOf(filter, { items: plan.items, today }), places);
  return { plan: described(kept, filter), leftOut: leftOutOf(plan, kept) };
}
