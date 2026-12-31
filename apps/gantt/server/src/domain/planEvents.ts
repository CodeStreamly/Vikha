// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What happened in the plan, read from what the plan already keeps: a milestone's moves in its tasks' history, the
 * receipts and procurements in their logs, the days the plan's dates reach, and the weeks a person is over capacity.
 *
 * @remarks
 * Nothing is stored for them: each event is read again from the plan every time, with an id that stays the same for
 * as long as the fact it tells holds, so whoever follows the plan can tell a new event from one it already heard. A
 * milestone is an epic of the plan. A payment comes due on the day it is expected, as the page counts it
 * (`expectedDue`), while money is still owed on it: never one with no amount, in question or taken out. A milestone is late from the day after its due day while it is
 * overdue by the page's rule (`overdueSince`: not done, canceled or ongoing). A person over capacity in a week, by the
 * load rule the page draws with (`overCapacity`), is told on the day it is found, once for each person and week.
 */
import {
  expectedDue,
  isExpected,
  itemByKey,
  isPaid,
  major,
  money,
  moneyOf,
  overCapacity,
  overdueSince,
  type GanttItem,
  type GanttPayment,
  type GanttPlan,
  type LoadRules,
  type LogEntry,
} from '@vikha/domain';
import { addDays, byText, day } from './days.ts';

/** A kind of event an agent may follow. */
export type PlanEventName =
  | 'milestone.moved'
  | 'milestone.late'
  | 'payment.received'
  | 'payment.due'
  | 'procurement.added'
  | 'person.over_capacity';

/** What the events are read on: the team's day, and the load's rules from Settings. */
export interface PlanReading {
  readonly today: string;
  readonly load: LoadRules;
}

/** A value an event tells. */
type Told = string | number | null;

/** One thing that happened in the plan: an id that never changes, when it happened (a day or a minute), what it tells. */
export interface PlanEvent {
  readonly id: string;
  readonly at: string;
  readonly data: Readonly<Record<string, Told>>;
}

/** The events read from each of these, leaving out those that tell none. */
function eventsFrom<T>(items: readonly T[], read: (item: T, place: number) => PlanEvent | null): PlanEvent[] {
  return items.map(read).filter((event) => event !== null);
}

/** The milestones of the plan: its epics. */
function milestonesOf(plan: GanttPlan): GanttItem[] {
  return plan.items.filter((item) => item.type === 'epic');
}

/** What tells the milestone in the id of an event: the first key it had, so neither another key nor its way back makes an event new. */
function firstKey({ key, formerKeys = [] }: GanttItem): string {
  return formerKeys[0] ?? key;
}

/** Each move of a milestone's due day its history records, on the day it was made. */
function milestonesMoved(plan: GanttPlan): PlanEvent[] {
  return milestonesOf(plan).flatMap((item) => {
    const { key: milestone, title, project, history } = item;
    return eventsFrom(history, ({ field, from, to, by, at }) => {
      const on = day(at);
      if (field !== 'due' || on === null) return null;
      const id = `milestone.moved:${firstKey(item)}:${on}:${from ?? ''}:${to ?? ''}`;
      return { id, at: on, data: { milestone, title, project, from, to, by } };
    });
  });
}

/** Each milestone overdue today, on the first day it was late. */
function milestonesLate(plan: GanttPlan, { today }: PlanReading): PlanEvent[] {
  const itemOf = itemByKey(plan.items);
  return eventsFrom(milestonesOf(plan), (item) => {
    const due = overdueSince(item, today, itemOf);
    if (due === null) return null;
    const { key: milestone, title, project } = item;
    const id = `milestone.late:${firstKey(item)}:${due}`;
    return { id, at: addDays(due, 1), data: { milestone, title, project, due } };
  });
}

/** A record with a log: a payment or a procurement. */
interface Logged {
  readonly id: string | null;
  readonly log?: readonly LogEntry<string>[] | undefined;
}

/**
 * Each step of these records' logs that did this action, as an event of this kind: what `tell` says of its record, and
 * who made the step and why.
 */
function stepsTold<R extends Logged>(
  name: PlanEventName,
  records: readonly R[],
  about: [string, (record: R) => Readonly<Record<string, Told>>],
): PlanEvent[] {
  const [action, tell] = about;
  return records.flatMap((record) =>
    eventsFrom(record.log ?? [], ({ action: done, at, summary, comment, by, agent }, place) => {
      if (done !== action) return null;
      const told = { ...tell(record), summary, comment, by, ...(agent === undefined ? {} : { agent }) };
      return { id: `${name}:${record.id ?? ''}:${String(place)}`, at, data: told };
    }),
  );
}

/** Each receipt added to a payment, at the moment it was recorded. */
function paymentsReceived(plan: GanttPlan): PlanEvent[] {
  return stepsTold('payment.received', plan.payments ?? [], [
    'receipt.add',
    ({ id, title, project, currency }) => ({ payment: id, title, project, currency }),
  ]);
}

/** What is still owed on a payment, in major units of its currency. */
function owedOn({ amount, currency, received }: GanttPayment & { readonly amount: number }): number {
  const came = received.reduce((sum, receipt) => sum + moneyOf(receipt.amount, currency).minor, 0);
  return major(money(moneyOf(amount, currency).minor - came, currency));
}

/**
 * Each payment to expect with money still owed on it, on the day it is expected (told once that day has come); one of which the
 * share that counts as paid has come is owed nothing, and one forecast from a milestone with no day is not due on any.
 */
function paymentsDue(plan: GanttPlan): PlanEvent[] {
  return eventsFrom((plan.payments ?? []).filter(isExpected), (payment) => {
    const { id: paymentId, title, project, amount, currency, dueByContract: byContract } = payment;
    const { day: due, basis } = expectedDue(plan.items, payment);
    const owed = owedOn(payment);
    const isSettled = owed <= 0 || (plan.finance !== undefined && isPaid(payment, plan.finance));
    if (due === null || isSettled) return null;
    const told = { payment: paymentId, title, project, due, basis, byContract, amount, owed, currency };
    return { id: `payment.due:${paymentId}:${due}`, at: due, data: told };
  });
}

/** Each person over capacity in a week from this one to the horizon, told on the day it is read. */
function peopleOverCapacity(plan: GanttPlan, reading: PlanReading): PlanEvent[] {
  return overCapacity({ ...plan, today: reading.today }, reading.load).map((over) => ({
    id: `person.over_capacity:${over.person}:${over.week}`,
    at: reading.today,
    data: { ...over },
  }));
}

/** Each procurement added, at the moment it was recorded. */
function procurementsAdded(plan: GanttPlan): PlanEvent[] {
  return stepsTold('procurement.added', plan.costs ?? [], [
    'cost.add',
    ({ id, kind, title, vendor, project, amount, currency, billing }) => ({
      ...{ procurement: id, kind, title, vendor, project },
      ...{ amount, currency, billing },
    }),
  ]);
}

/** How each kind of event is read from the plan on a day. */
const READERS: Readonly<Record<PlanEventName, (plan: GanttPlan, reading: PlanReading) => PlanEvent[]>> = {
  'milestone.moved': milestonesMoved,
  'milestone.late': milestonesLate,
  'payment.received': paymentsReceived,
  'payment.due': paymentsDue,
  'procurement.added': procurementsAdded,
  'person.over_capacity': peopleOverCapacity,
};

/** Every event of this kind the plan holds up to today, oldest first (by id within the same moment). */
export function planEvents(plan: GanttPlan, name: PlanEventName, reading: PlanReading): PlanEvent[] {
  return READERS[name](plan, reading)
    .filter((event) => event.at < addDays(reading.today, 1))
    .sort((a, b) => byText(a.at, b.at) || byText(a.id, b.id));
}
