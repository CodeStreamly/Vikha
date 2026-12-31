// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo studio's money, project by project: its payments, the money received on them, what it pays for, and the
 * tools and the other costs the studio pays for from its first day.
 *
 * @remarks
 * The studio's timeline is fixed by its seeds and the catalog pins Faker, so a project's amounts and days are the
 * invented data itself, asserted as they are; the rules they follow are named in each title. The projects: the fifth,
 * in euros, with five milestones; the second, in dollars; the third, in pounds, the one a referral brought.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { moneyOf, studioOverheads, studioTools } from '../../src/infrastructure/demo/ledger.ts';
import { projectsUntil, type DemoProject } from '../../src/infrastructure/demo/projects.ts';

/** The studio's project with this number. */
function project(number: number): DemoProject | undefined {
  return projectsUntil('2027-06-18').find((one) => one.number === number);
}

/** A project's money, from its own seed. */
function money(number: number): ReturnType<typeof moneyOf> | undefined {
  const found = project(number);
  return found === undefined ? undefined : moneyOf(found);
}

test("a project's payments: a fifth in advance on its first day, then one per milestone on 14 or 30 days' terms, the last taking the rest", () => {
  const payments = money(5)?.payments ?? [];
  const rows = payments.map(({ row, amount, due }) => [
    ...[row.id, row.what, row.trigger, row.terms_days, row.milestone_epic ?? null, row.invoice_task ?? null],
    ...[amount, due],
  ]);
  const unlike = payments.filter(({ row, amount, due }) => row.amount !== amount || row.due_by_contract !== due);
  assert.deepEqual(
    [rows, unlike],
    [
      [
        ['PAY-51', 'Advance', 'start', 0, null, null, 10_600, '2026-08-10'],
        ['PAY-52', 'Discovery', 'milestone', 14, 'DEMO-501', 'DEMO-504', 8500, '2026-09-15'],
        ['PAY-53', 'UX and UI design', 'milestone', 30, 'DEMO-505', 'DEMO-509', 8500, '2026-11-14'],
        ['PAY-54', 'Build', 'milestone', 14, 'DEMO-510', 'DEMO-516', 8500, '2027-01-08'],
        ['PAY-55', 'Beta', 'milestone', 30, 'DEMO-517', 'DEMO-520', 8500, '2027-02-18'],
        ['PAY-56', 'Store release', 'milestone', 14, 'DEMO-521', 'DEMO-524', 8400, '2027-02-22'],
      ],
      [],
    ],
  );
});

test("money comes in about its due day at a rate near the planning one, the first milestone's in two parts, an even project's last payment weeks late", () => {
  const received = (number: number): unknown[] =>
    money(number)?.receipts.map((one) => [one.payment, one.date, one.amount, one.rate, one.rateSource]) ?? [];
  assert.deepEqual(
    [received(5), received(2).slice(4)],
    [
      [
        ['PAY-51', '2026-08-12', 10_600, 1.1119, 'manual'],
        ['PAY-52', '2026-09-15', 4300, 1.0686, 'manual'],
        ['PAY-52', '2026-10-10', 4200, 1.049, 'manual'],
        ['PAY-53', '2026-11-14', 8500, 1.0849, 'manual'],
        ['PAY-54', '2027-01-10', 8500, 1.0748, 'manual'],
        ['PAY-55', '2027-02-21', 8500, 1.0881, 'manual'],
        ['PAY-56', '2027-02-22', 8400, 1.0527, 'manual'],
      ],
      [
        ['PAY-24', '2026-07-24', 6100, 1, 'manual'],
        ['PAY-25', '2026-10-15', 6100, 1, 'manual'],
      ],
    ],
  );
});

test('money in dollars is received at the rate of one, and a payment is received before its due day too', () => {
  assert.deepEqual(
    money(2)
      ?.receipts.slice(0, 3)
      .map((one) => [one.payment, one.date, one.amount, one.rate]),
    [
      ['PAY-21', '2026-03-06', 6100, 1],
      ['PAY-22', '2026-04-18', 3100, 1],
      ['PAY-22', '2026-05-11', 3000, 1],
    ],
  );
});

test('a project pays its contractor once and its subscriptions monthly, and the referred one a fee of a share of its total in dollars', () => {
  const costs = money(3)?.costs.map((one) => [one.kind, one.title, one.amount, one.billing, one.from, one.to]);
  const notes = money(3)?.costs.map((one) => [one.currency, one.note, one.owner, one.seats, one.payments ?? null]);
  assert.deepEqual(
    [costs, notes],
    [
      [
        ['contractor', 'Product photography', 1750, 'once', '2026-04-27', null],
        ['tool', 'Shop platform plan', 79, 'month', '2026-06-01', null],
        ['fee', 'Referral of Maggio Group', 1800, 'once', '2026-04-06', null],
      ],
      [
        ['USD', '', 'acct-pm', null, null],
        ['USD', '', 'acct-pm', null, null],
        ['USD', '', 'acct-pm', null, ['PAY-31']],
      ],
    ],
  );
});

test('the studio pays for its tools from its first day, with no project and no end', () => {
  assert.deepEqual(studioTools()[0], {
    kind: 'tool',
    title: 'Design tool',
    vendor: 'Canvasly',
    project: null,
    amount: 15,
    currency: 'USD',
    billing: 'month',
    from: '2026-01-01',
    to: null,
    seats: 2,
    owner: 'acct-lee',
    note: '',
  });
});

test('#24 AC4: the studio pays its rent and its accounting monthly from its first day, for the whole company', () => {
  const costs = studioOverheads();
  assert.deepEqual(
    costs.map(({ title, category, billing }) => [title, category, billing]),
    [
      ['Office rent', 'rent', 'month'],
      ['Bookkeeping', 'accounting', 'month'],
    ],
  );
  assert.deepEqual(costs[0], {
    kind: 'overhead',
    category: 'rent',
    title: 'Office rent',
    vendor: 'Quayside Rooms',
    project: null,
    amount: 950,
    currency: 'USD',
    billing: 'month',
    from: '2026-01-01',
    to: null,
    seats: null,
    owner: 'acct-pm',
    note: '',
  });
});
