// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The money of a plan as our database keeps it: the payments, the procurements and the planning rates.
 *
 * @remarks
 * A currency a record is first in gets the rate offered then, which is kept: from then on the plan counts it at that
 * rate, whatever the source says later. Reading a plan where every currency has a rate writes nothing.
 */
import type { GanttPlan } from '@vikha/domain';
import { startingFinance } from '../domain/importing.ts';
import { PAYMENTS_NOTE, place } from '../domain/placing.ts';
import { financeOf, ratesToTake, withTaken, type DayRates } from '../domain/planningRates.ts';
import { costShown, paymentMoved, type CalledNow, type StoredFinance } from '../domain/stored.ts';
import type { CostsStore, PaymentsStore } from './ports.ts';
import type { PlanRates } from './rates.ts';

/** Where the money is read. */
export interface MoneySources {
  readonly payments: PaymentsStore;
  readonly costs?: CostsStore | null;
  /** The official rates; without them a currency has a rate only when the payments file gave one. */
  readonly rates?: PlanRates | null;
}

/** The payments of a plan, and since when they are known; nothing of either while there is none. */
type PaymentsIn = Pick<GanttPlan, 'payments' | 'unplaced' | 'paymentsAsOf'>;

/** The money of a plan, and the notes about it. */
interface MoneyIn {
  readonly money: PaymentsIn & Pick<GanttPlan, 'costs' | 'finance'>;
  readonly notes: readonly string[];
  /** Whether every rate the plan counts by is kept: a plan with one that is not is to be read again. */
  readonly hasKeptRates: boolean;
}

/** The payments on the plan, known since then or since their last change, and what of them cannot be drawn. */
async function paymentsOn(
  plan: GanttPlan,
  { payments, since }: { readonly payments: PaymentsStore; readonly since: string },
  called: CalledNow,
): Promise<{ readonly money: PaymentsIn; readonly notes: string[] }> {
  const stored = (await payments.all()).map((payment) => paymentMoved(payment, called));
  const got = place(stored, plan);
  const told = new Set([...got.payments, ...got.unplaced].map(({ id }) => id));
  const logs = stored.flatMap(({ id, log }) => (told.has(id) ? log : []));
  const paymentsAsOf = [since, ...logs.map(({ at }) => at)].toSorted().reduceRight((latest) => latest);
  const unplaced = got.unplaced.length > 0 ? { unplaced: got.unplaced } : {};
  const money = { payments: got.payments, paymentsAsOf, ...unplaced };
  return { money, notes: got.gaps.map((gap) => `${PAYMENTS_NOTE}${gap}`) };
}

/** The settings kept, the records they are for, and the rates offered now. */
interface Rating {
  readonly kept: StoredFinance;
  readonly records: MoneyIn['money'];
  readonly offered: DayRates | null;
}

/** The rates offered now: the day's own list is waited for only when one of its rates is to be kept. */
async function offeredFor(
  { kept, records }: Pick<Rating, 'kept' | 'records'>,
  rates: PlanRates,
): Promise<DayRates | null> {
  const known = await rates.offered();
  return ratesToTake(kept, records, known) === null ? known : rates.ofDay();
}

/**
 * The settings with a rate of each currency the records are in, where one is offered: kept now when it had none.
 *
 * @remarks
 * A rate that could not be kept is on the plan all the same, and the failure is told: the next reading keeps it.
 */
async function ratesFor(
  { kept, records, offered }: Rating,
  { payments, rates }: MoneySources,
): Promise<{ readonly settings: StoredFinance; readonly hasKeptRates: boolean }> {
  const taken = ratesToTake(kept, records, offered);
  if (taken === null) return { settings: kept, hasKeptRates: true };
  try {
    return { settings: await payments.keepRates(taken), hasKeptRates: true };
  } catch (error) {
    rates?.reporter.report(error, { action: 'keep the rates taken' });
    return { settings: withTaken(kept, taken), hasKeptRates: false };
  }
}

/** The money put into this plan, as it is kept now, each record about the project and the task as they are now. */
export async function moneyIn(plan: GanttPlan, sources: MoneySources, called: CalledNow): Promise<MoneyIn> {
  const { payments, costs: store, rates } = sources;
  const costs = (await store?.all())?.map((cost) => costShown({ ...cost, project: called.project(cost.project) }));
  const kept = (await payments.finance()) ?? startingFinance(null);
  const { since } = kept;
  const paid =
    since === null
      ? { money: {}, notes: [`${PAYMENTS_NOTE}none imported yet; the chart shows no payments`] }
      : await paymentsOn(plan, { payments, since }, called);
  const records = { ...(costs && { costs }), ...paid.money };
  const offered = rates ? await offeredFor({ kept, records }, rates) : null;
  const { settings, hasKeptRates } = await ratesFor({ kept, records, offered }, sources);
  return { money: { ...records, finance: financeOf(settings, offered) }, notes: paid.notes, hasKeptRates };
}
