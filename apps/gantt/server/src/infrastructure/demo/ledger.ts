// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo studio's money: each project's payments (an advance, then one per milestone), the money
 * received on them, and what the studio pays for (its tools, its rent and accounting, each project's contractor and
 * subscriptions, one referral fee).
 *
 * @remarks
 * A project is priced at the studio's hourly rate over its estimates. Most payments come in around their due day;
 * the last payment of every second project comes six to eight weeks late, and every project's first milestone's
 * payment in two parts. Amounts and delays come from the project's own money seed, so the past never changes.
 */
import type { Faker } from '@faker-js/faker';
import type { DemoCost, DemoReceipt } from '../../application/ports.ts';
import { addDays } from '../../domain/days.ts';
import type { RawPayment } from '../../domain/raw.ts';
import { monthOf, STUDIO_START } from './calendar.ts';
import type { DemoProject } from './projects.ts';
import { companyName, SEEDS, seeded } from './random.ts';
import { studioFile } from './sources.ts';

/** A payment of a project as the payments file holds it, with the day it falls due and its amount. */
interface DemoPayment {
  readonly row: RawPayment & { readonly id: string };
  readonly due: string;
  readonly amount: number;
}

/** A project's money: its payments, the money received on them, and its procurements. */
interface ProjectMoney {
  readonly payments: readonly DemoPayment[];
  readonly receipts: readonly DemoReceipt[];
  readonly costs: readonly DemoCost[];
}

/** The amount rounded to a step. */
function roundTo(amount: number, step: number): number {
  return Math.round(amount / step) * step;
}

/** The project's total in its currency: its estimated hours at the studio's rate, to the nearest 500. */
function totalOf(project: DemoProject): number {
  const hours = project.milestones.flatMap((one) => one.tasks).reduce((sum, task) => sum + task.estimate, 0);
  return roundTo((hours * studioFile().hourlyRate) / project.rate, 500);
}

/** The project's payments: a fifth in advance, the rest split between its milestones, the first on 14 days' terms. */
function paymentsOf(project: DemoProject, faker: Faker): DemoPayment[] {
  const total = totalOf(project);
  const advance = roundTo(total / 5, 100);
  const { milestones } = project;
  const each = roundTo((total - advance) / milestones.length, 100);
  const base = { client: project.client, project: project.name, currency: project.currency };
  const id = (index: number): string => `PAY-${String(project.number * 10 + index)}`;
  const first = { ...base, id: id(1), what: 'Advance', trigger: 'start', terms_days: 0, amount: advance };
  const rest = milestones.map((milestone, index) => {
    const terms = index === 0 ? 14 : faker.helpers.arrayElement([14, 30]);
    const due = addDays(milestone.due, terms);
    const invoice = milestone.tasks.find((task) => task.isInvoice)?.key;
    const amount = index === milestones.length - 1 ? total - advance - each * index : each;
    const hung = { trigger: 'milestone', milestone_epic: milestone.key, invoice_task: invoice, terms_days: terms };
    const row = { ...base, id: id(index + 2), what: milestone.title, ...hung, amount, due_by_contract: due };
    return { row, due, amount };
  });
  return [{ row: { ...first, due_by_contract: project.start }, due: project.start, amount: advance }, ...rest];
}

/** One receipt on a project's payment: on the day, this amount, at a rate near the planning one. */
function receipt(faker: Faker, on: readonly [DemoProject, DemoPayment], paid: readonly [string, number]): DemoReceipt {
  const [project, payment] = on;
  const spread = project.currency === 'USD' ? 1 : faker.number.float({ min: 0.97, max: 1.03 });
  const rate = Math.round(project.rate * spread * 10_000) / 10_000;
  return { payment: payment.row.id, date: paid[0], amount: paid[1], rate, rateSource: 'manual' };
}

/** The money received on a project's payments: late, in two parts, or around the due day. */
function receiptsOf(project: DemoProject, payments: readonly DemoPayment[], faker: Faker): DemoReceipt[] {
  return payments.flatMap((payment, index) => {
    const { amount } = payment;
    const on = [project, payment] as const;
    const after = (min: number, max: number): string => addDays(payment.due, faker.number.int({ min, max }));
    if (project.number % 2 === 0 && index === payments.length - 1) {
      return [receipt(faker, on, [after(42, 56), amount])];
    }
    if (index === 1) {
      const half = roundTo(amount / 2, 100);
      return [receipt(faker, on, [after(0, 5), half]), receipt(faker, on, [after(20, 30), amount - half])];
    }
    return [receipt(faker, on, [after(-3, 7), amount])];
  });
}

/** What a project pays for: its contractor once, its subscriptions, and the referral fee of the one referred. */
function costsOf(project: DemoProject, payments: readonly DemoPayment[], faker: Faker): DemoCost[] {
  const { seat, referral } = studioFile();
  const base = { project: project.name, currency: 'USD', seats: null, owner: seat, note: '', to: null };
  const startOf = (index: number): string => project.milestones[index]?.start ?? project.start;
  const [title, amount, at] = project.kind[2];
  const vendor = companyName(faker);
  const contractor = { ...base, kind: 'contractor' as const, title, vendor, billing: 'once' as const };
  const hired = {
    ...contractor,
    amount: roundTo(amount * faker.number.float({ min: 0.9, max: 1.2 }), 50),
    from: startOf(at),
  };
  const subscriptions = project.kind[3].map(([name, by, monthly, from, to]) => ({
    ...base,
    kind: 'tool' as const,
    title: name,
    vendor: by,
    amount: monthly,
    billing: 'month' as const,
    from: startOf(from),
    to: to === null ? null : (project.milestones[to]?.due ?? project.end),
  }));
  if (project.number !== referral[0]) return [hired, ...subscriptions];
  const usd = totalOf(project) * project.rate;
  const fee = { ...base, kind: 'fee' as const, title: `Referral of ${project.client}`, vendor: companyName(faker) };
  const paid = { amount: roundTo(usd * referral[1], 50), billing: 'once' as const, from: project.start };
  return [hired, ...subscriptions, { ...fee, ...paid, payments: payments.slice(0, 1).map(({ row }) => row.id) }];
}

/** A project's money, from its own money seed. */
export function moneyOf(project: DemoProject): ProjectMoney {
  const faker = seeded(monthOf(project.start), SEEDS.money, project.number);
  const payments = paymentsOf(project, faker);
  const costs = costsOf(project, payments, faker);
  return { payments, receipts: receiptsOf(project, payments, faker), costs };
}

/** What every cost of the whole studio is alike in: in dollars, from its first day, with no end. */
const OF_STUDIO = { project: null, currency: 'USD', from: STUDIO_START, to: null, note: '' } as const;

/** The tools the studio pays for from its first day. */
export function studioTools(): DemoCost[] {
  return studioFile().tools.map(([title, vendor, amount, billing, seats, owner]) => {
    const paid = { title, vendor, amount, billing, owner };
    return { ...OF_STUDIO, ...paid, kind: 'tool', seats };
  });
}

/** The studio's other costs, from its first day: what its office and its accounting take. */
export function studioOverheads(): DemoCost[] {
  return studioFile().overheads.map(([title, vendor, amount, billing, category, owner]) => ({
    ...OF_STUDIO,
    kind: 'overhead',
    ...{ category, title, vendor, amount, billing, seats: null, owner },
  }));
}
