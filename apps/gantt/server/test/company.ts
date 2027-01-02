// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A company whose rates come from a source, over the fixtures' tasks: its payments, its plans, its money and its clock.
 *
 * @remarks
 * A task of no milestone is of a second project, Lumen Works, so that a person may see the money of one of the two.
 */
import type { StandingChange } from '@vikha/domain';
import type { Clock, ExchangeRates } from '../src/application/ports.ts';
import { PaymentsService } from '../src/application/money.ts';
import type { PlanSources } from '../src/application/planSources.ts';
import { ratesToday } from '../src/application/rates.ts';
import { PlanService } from '../src/application/refresh.ts';
import { OWNERS_RIGHTS, type Rights } from '../src/domain/rights.ts';
import { makePlanSources } from './moneyServices.ts';
import { makePaymentSent, standingChange } from './openPayments.ts';
import { FakeRates, MemoryRates, ratesOver } from './rates.ts';
import { KeptReports } from './serving.ts';
import { MemoryCosts, MemoryPayments, sourcedTasks } from './support.ts';
import { saverOf } from './savers.ts';

/** The company, with everything a test changes or asks of it. */
export interface Company {
  readonly payments: MemoryPayments;
  readonly costs: MemoryCosts;
  readonly plans: PlanService;
  readonly money: PaymentsService;
  readonly reporter: KeptReports;
  /** Its day, 3 Dec 2026 until a test moves it. */
  readonly clock: Clock & { day: string };
}

/** What a company starts with: nothing of the money, a source that answers every day and no number of its changes, unless given. */
interface CompanyGiven extends Pick<PlanSources, 'lastChange'> {
  readonly payments?: MemoryPayments;
  readonly source?: ExchangeRates;
  readonly cache?: MemoryRates;
}

/** A company with these payments, over this source of rates and these lists kept. */
export function makeCompany(given: CompanyGiven = {}): Company {
  const { payments = new MemoryPayments(), source = new FakeRates(), cache = new MemoryRates() } = given;
  const [reporter, costs] = [new KeptReports(), new MemoryCosts()];
  const clock = {
    day: '2026-12-03',
    today: (): string => clock.day,
    minute: (): string => `${clock.day}T14:05`,
  };
  const official = ratesOver({ source, cache, clock, reporter });
  const rates = ratesToday(official, clock, reporter);
  const base = makePlanSources(payments, costs);
  const tasks = sourcedTasks().map((task) => (task.item.key === 'AC-6' ? { ...task, project: 'Lumen Works' } : task));
  const { lastChange } = given;
  const counted = lastChange === undefined ? {} : { lastChange };
  const sources = { ...base, tasks: { ...base.tasks, tasks: () => Promise.resolve(tasks) }, clock, rates, ...counted };
  const plans = new PlanService(sources);
  return { payments, costs, plans, money: new PaymentsService({ payments, plans, clock }), reporter, clock };
}

/** Add 4000 of this currency to the company's payments of the website as its owner, or of another project, with other rights. */
export async function addMoney(
  { money }: Company,
  currency: string,
  { project = 'acmewebsite', rights = OWNERS_RIGHTS }: { readonly project?: string; readonly rights?: Rights } = {},
): Promise<void> {
  const change: Omit<StandingChange, 'summary'> = standingChange('payment.add');
  await money.add(makePaymentSent({ amount: 4000, currency, project }), { ...saverOf(rights), change });
}
