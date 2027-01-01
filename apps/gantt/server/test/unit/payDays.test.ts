// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who is sent what of a payment (#564): all of it, its day alone by a milestone's acceptance, or nothing; and whether a
 * project is paid, told to who sees none of its payments.
 */
import assert from 'node:assert/strict';
import type { GanttPayment, GanttPlan, RoleRows, UnplacedPayment } from '@vikha/domain';
import { readyRole } from '@vikha/domain';
import { test } from 'vitest';
import { planSeen } from '../../src/domain/seen.ts';
import { makeLogEntry } from '../factories.ts';
import { makeOut, makeQuestion } from '../openPayments.ts';
import { makeEmptyPlan, makeMilestone, makePlanPayment } from '../planning.ts';
import { rightsBy, rightsByEach } from '../rights.ts';

/** To see all of a kind. */
const ALL = { do: ['see'], whose: 'projects' } as const;

/** The site, its one milestone, and these payments of it. */
function makeSite(payments: GanttPayment[], over: Partial<GanttPlan> = {}): GanttPlan {
  return makeEmptyPlan({
    projects: [{ id: 'site', name: 'Site', priority: 1, team: [] }],
    items: [makeMilestone({ key: 'AC-1' })],
    finance: { reporting: 'USD', rates: { USD: 1 }, paidShare: 0.95 },
    ...{ payments, ...over },
  });
}

/** A payment by the acceptance of the site's milestone, with a history. */
function makeReleased(over: Partial<GanttPayment> = {}): GanttPayment {
  return makePlanPayment({ epic: 'AC-1', trigger: 'after', log: [makeLogEntry('payment.edit')], ...over });
}

/** The plan as one with these ticks on the site, and none on another project, is sent it. */
function seenBy(can: RoleRows, plan: GanttPlan, projects: readonly string[] = ['site']): GanttPlan {
  return planSeen(plan, { rights: rightsByEach([[can, projects]], plan), team: new Set() });
}

test('one who sees the acceptance and not the payments is told the day of a payment, its amount closed, and no more', () => {
  const payment = makeReleased({ received: [{ date: '2026-12-01', amount: 1 }] });
  const { payments, payDays, finance } = seenBy({ acceptance: ALL }, makeSite([payment]));
  const { id, project, title, currency, dueByContract, termsDays } = payment;
  assert.deepEqual(
    [payments, finance, payDays],
    [
      undefined,
      undefined,
      [
        {
          ...{ id, project, epic: 'AC-1', task: null, trigger: 'after', title, currency, dueByContract, termsDays },
          ...{ amount: 0, closed: true, amountWhy: null, awaitedSince: null, question: null },
          ...{ invoices: [], received: [] },
        },
      ],
    ],
  );
});

test('they are told that there is no amount and why, and that it is in question since a day, not what it depends on', () => {
  const awaited = { amount: null, amountWhy: 'client', awaitedSince: '2026-11-20' } as const;
  const { payDays = [] } = seenBy(
    { acceptance: ALL },
    makeSite([makeReleased(awaited), makeReleased({ id: 'P-2', question: makeQuestion() })]),
  );
  assert.deepEqual(
    payDays.map(({ amount, amountWhy, awaitedSince, question }) => [amount, amountWhy, awaitedSince, question]),
    [
      [null, 'client', '2026-11-20', null],
      [0, null, null, { on: null, by: null, at: '2026-12-01T10:00' }],
    ],
  );
});

test('a payment paid, taken out, before the work or of a milestone they are not sent is told to none of them', () => {
  const closed = [
    makeReleased({ received: [{ date: '2026-12-01', amount: makePlanPayment().amount ?? 0 }] }),
    makeReleased({ out: makeOut() }),
    makeReleased({ trigger: 'before' }),
    makeReleased({ epic: null }),
    makeReleased({ epic: 'GONE-1' }),
  ];
  assert.equal(seenBy({ acceptance: ALL }, makeSite(closed)).payDays, undefined);
});

test('a day of ongoing work comes with that work, by its name and dates, also when the plan is narrowed again', () => {
  const plan = makeSite([makeReleased()], { items: [makeMilestone({ key: 'AC-1', loe: true, assignee: 'omar' })] });
  const sent = [{ acceptance: ALL }, { payments: ALL }, { risks: ALL }].map((can) => seenBy(can, plan));
  const [day] = sent;
  assert.ok(day !== undefined);
  assert.deepEqual(
    [...sent, seenBy({ acceptance: ALL }, day)].map(({ items, payDays }) => [
      items.map(({ key, loe, assignee }) => [key, loe, assignee]),
      payDays?.length,
    ]),
    [
      [[['AC-1', true, null]], 1],
      [[['AC-1', true, null]], undefined],
      [[], undefined],
      [[['AC-1', true, null]], 1],
    ],
  );
});

test('one who sees the payments, one who sees neither, and one of another project are told of no such day', () => {
  const plan = makeSite([makeReleased()]);
  const sent = [
    seenBy({ acceptance: ALL, payments: ALL }, plan),
    seenBy({ tasks: ALL }, plan),
    seenBy({ acceptance: ALL }, plan, ['app']),
  ];
  assert.deepEqual(
    sent.map(({ payDays, payments }) => [payDays, payments?.length]),
    [
      [undefined, 1],
      [undefined, undefined],
      [undefined, undefined],
    ],
  );
});

test('the client’s own people are sent nothing of a payment, though they accept the work', () => {
  const plan = makeSite([makeReleased()]);
  const rights = rightsBy(readyRole('client'), plan, { projects: ['site'] });
  const { payDays, payments } = planSeen(plan, { rights, team: new Set() });
  assert.deepEqual([payDays, payments], [undefined, undefined]);
});

test('a plan that holds no payments, or no money settings, has no such days to tell', () => {
  const { payments: none, ...bare } = makeSite([]);
  const { finance, ...unset } = makeSite([makeReleased()]);
  assert.deepEqual([none, finance?.paidShare], [[], 0.95]);
  assert.deepEqual(
    [bare, unset].map((plan) => 'payDays' in seenBy({ acceptance: ALL }, plan)),
    [false, false],
  );
});

test('the days told already are narrowed again with the plan they are in', () => {
  const plan = makeSite([makeReleased()]);
  const { payDays = [] } = seenBy({ acceptance: ALL }, plan);
  const told = makeSite([], { payDays });
  const again = [
    seenBy({ acceptance: ALL }, told),
    seenBy({ acceptance: ALL }, told, ['app']),
    seenBy({ payments: ALL }, told),
  ];
  assert.deepEqual(
    again.map((seen) => seen.payDays?.length),
    [1, undefined, undefined],
  );
});

/** The site's payment with no agreed day. */
function makeUndated(over: Partial<UnplacedPayment> = {}): UnplacedPayment {
  const { id, title, amount, currency, received } = makePlanPayment();
  const undated = { dueByContract: null, reason: 'noDate', project: 'site', label: 'Site' } as const;
  return { id, title, amount, currency, received, ...undated, ...over };
}

test('a project is paid by one payment that is not taken out, its day agreed or not', () => {
  const out = makeOut();
  const plans = [
    makeSite([makeReleased()]),
    makeSite([makeReleased({ out })]),
    makeSite([], { unplaced: [makeUndated()] }),
    makeSite([], { unplaced: [makeUndated({ out })] }),
    makeSite([]),
  ];
  assert.deepEqual(
    plans.map((plan) => seenBy({ tasks: ALL }, plan).projects.map(({ paid }) => paid)),
    [[true], [false], [true], [false], [false]],
  );
});

test('a line that answered a question or put a payment back hides no move that came after it', () => {
  const moved = { ...makeLogEntry('payment.edit'), before: { project: 'app', title: 'Launch', step: 2 } };
  const lines = [
    { ...makeLogEntry('payment.edit'), before: { question: makeQuestion() } },
    { ...makeLogEntry('payment.back'), before: { out: makeOut(), step: 1 } },
  ];
  const plan = makeSite([makeReleased({ log: [...lines, moved, ...lines] })]);
  const [seen] = seenBy({ payments: ALL }, plan).payments ?? [];
  assert.deepEqual(
    seen?.log?.map(({ before }) => before !== undefined),
    [false, false, false, true, true],
  );
});
