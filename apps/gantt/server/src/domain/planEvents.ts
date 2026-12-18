// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What happened in the plan, read from what the plan already keeps: a milestone's moves in its tasks' history, the
 * receipts and procurements in their logs, and the days the plan's dates reach.
 *
 * @remarks
 * Nothing is stored for them: each event is read again from the plan every time, with an id that stays the same for
 * as long as the fact it tells holds, so whoever follows the plan can tell a new event from one it already heard. A
 * milestone is an epic of the plan. A payment comes due on its day by contract while money is still owed on it; a
 * milestone is late from the day after its due day while it is not done.
 */
import { major, money, moneyOf, type GanttItem, type GanttPayment, type GanttPlan, type LogEntry } from '@vikha/domain';
import { addDays, byText, day } from './days.ts';

/** A kind of event an agent may follow. */
export type PlanEventName =
  'milestone.moved' | 'milestone.late' | 'payment.received' | 'payment.due' | 'procurement.added';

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

/** Each move of a milestone's due day its history records, on the day it was made. */
function milestonesMoved(plan: GanttPlan): PlanEvent[] {
  return milestonesOf(plan).flatMap(({ key: milestone, title, project, history }) =>
    eventsFrom(history, ({ field, from, to, by, at }) => {
      const on = day(at);
      if (field !== 'due' || on === null) return null;
      const id = `milestone.moved:${milestone}:${on}:${from ?? ''}:${to ?? ''}`;
      return { id, at: on, data: { milestone, title, project, from, to, by } };
    }),
  );
}

/** Each milestone not done that has a due day, on the first day it is late (told once that day has come). */
function milestonesLate(plan: GanttPlan): PlanEvent[] {
  return eventsFrom(milestonesOf(plan), ({ key: milestone, title, project, due, cat }) => {
    if (due === null || cat === 'done') return null;
    return { id: `milestone.late:${milestone}:${due}`, at: addDays(due, 1), data: { milestone, title, project, due } };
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
    eventsFrom(record.log ?? [], ({ action: done, at, summary, comment, by }, place) => {
      if (done !== action) return null;
      return { id: `${name}:${record.id ?? ''}:${String(place)}`, at, data: { ...tell(record), summary, comment, by } };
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
function owedOn(payment: GanttPayment): number {
  const { currency } = payment;
  const received = payment.received.reduce((sum, receipt) => sum + moneyOf(receipt.amount, currency).minor, 0);
  return major(money(moneyOf(payment.amount, currency).minor - received, currency));
}

/** Each payment with money still owed on it, on its day by contract (told once that day has come). */
function paymentsDue(plan: GanttPlan): PlanEvent[] {
  return eventsFrom(plan.payments ?? [], (payment) => {
    const { id: paymentId, title, project, amount, currency, dueByContract: due } = payment;
    const owed = owedOn(payment);
    if (owed <= 0) return null;
    const told = { payment: paymentId, title, project, due, amount, owed, currency };
    return { id: `payment.due:${paymentId}:${due}`, at: due, data: told };
  });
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
const READERS: Readonly<Record<PlanEventName, (plan: GanttPlan) => PlanEvent[]>> = {
  'milestone.moved': milestonesMoved,
  'milestone.late': milestonesLate,
  'payment.received': paymentsReceived,
  'payment.due': paymentsDue,
  'procurement.added': procurementsAdded,
};

/** Every event of this kind the plan holds up to today, oldest first (by id within the same moment). */
export function planEvents(plan: GanttPlan, name: PlanEventName, today: string): PlanEvent[] {
  return READERS[name](plan)
    .filter((event) => event.at < addDays(today, 1))
    .sort((a, b) => byText(a.at, b.at) || byText(a.id, b.id));
}
