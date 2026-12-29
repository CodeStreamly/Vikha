// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The history of a payment that moved between projects, as one limited to some of them reads it: a change from or to a
 * project they do not see says only that there was one, at its place in the history.
 */
import assert from 'node:assert/strict';
import type { GanttPayment, PaymentLogEntry } from '@vikha/domain';
import { test } from 'vitest';
import { planSeen } from '../../src/domain/seen.ts';
import { makeLogEntry } from '../factories.ts';
import { makeNewTerms, termsChange, twoProjects } from '../moneyServices.ts';
import { makeEmptyPlan, makePlanPayment, makeViewer } from '../planning.ts';
import { loadedPayments } from '../support.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';
import { rightsOn } from '../rights.ts';
import { type Access, ROLE_TEMPLATES } from '../setAreas.ts';

/** A line that changed the terms of a payment of this project, the line of this place in the history. */
function makeTermsLine(project: string, step: number): PaymentLogEntry {
  const { title, amount, currency, dueByContract, termsDays } = makePlanPayment();
  const before = { project, title, amount, currency, dueByContract, termsDays, step };
  return { ...makeLogEntry('payment.edit', { summary: `Payment changed: line ${String(step)}` }), before };
}

/** The site's payment, once the app's: edited there, moved, given a receipt, edited here. */
function makeMovedPayment(): GanttPayment {
  const receipt = makeLogEntry('receipt.add', { summary: 'Received 5' });
  return makePlanPayment({
    log: [makeTermsLine('app', 0), makeTermsLine('app', 1), receipt, makeTermsLine('site', 3)],
  });
}

/** What the history tells one who sees these projects: each line's words, and the project it was of before. */
function toldTo(projects: Access['projects'], payment: GanttPayment): (readonly [string, string | undefined])[] {
  const access: Access = { ...ROLE_TEMPLATES.owner, projects };
  const seen = planSeen(makeEmptyPlan({ payments: [payment] }), makeViewer(access));
  return (seen.payments?.[0]?.log ?? []).map(({ summary, before }) => [summary, before?.project]);
}

test('one who does not see the project a payment came from reads only that it was changed there and moved', () => {
  assert.deepEqual(toldTo(['site'], makeMovedPayment()), [
    ['Payment changed', undefined],
    ['Payment changed', undefined],
    ['Received 5', undefined],
    ['Payment changed: line 3', 'site'],
  ]);
});

test('one who sees both projects reads the whole history', () => {
  const whole = [
    ['Payment changed: line 0', 'app'],
    ['Payment changed: line 1', 'app'],
    ['Received 5', undefined],
    ['Payment changed: line 3', 'site'],
  ];
  assert.deepEqual([toldTo(['site', 'app'], makeMovedPayment()), toldTo('all', makeMovedPayment())], [whole, whole]);
});

test('a change to a project not seen, before the payment came back, is not told either', () => {
  const back = makePlanPayment({ log: [makeTermsLine('site', 0), makeTermsLine('app', 1)] });
  assert.deepEqual(toldTo(['site'], back), [
    ['Payment changed', undefined],
    ['Payment changed', undefined],
  ]);
});

test('a receipt keeps its words while the payment was elsewhere, and hides no move that came after it', () => {
  const receipt = makeLogEntry('receipt.add', { summary: 'Received 5' });
  const back = makePlanPayment({ log: [makeTermsLine('site', 0), receipt, makeTermsLine('app', 2)] });
  assert.deepEqual(toldTo(['site'], back), [
    ['Payment changed', undefined],
    ['Received 5', undefined],
    ['Payment changed', undefined],
  ]);
});

test('a line not told keeps only who and when, without the reason given for it', () => {
  const access: Access = { ...ROLE_TEMPLATES.owner, projects: ['site'] };
  const line = { ...makeTermsLine('app', 0), comment: 'Moved from Lumen Works' };
  const plan = makeEmptyPlan({ payments: [makePlanPayment({ log: [line] })] });
  const { at, by, action } = line;
  assert.deepEqual(planSeen(plan, makeViewer(access)).payments?.[0]?.log, [
    { at, by, action, summary: 'Payment changed', comment: '', closed: true },
  ]);
});

test('a payment with no history yet is given none', () => {
  const access: Access = { ...ROLE_TEMPLATES.owner, projects: ['site'] };
  const plan = makeEmptyPlan({ payments: [makePlanPayment()] });
  assert.deepEqual(planSeen(plan, makeViewer(access)).payments, [makePlanPayment()]);
});

test('of the payments the chart could not place one limited to the site is sent the site’s, one with no history as it is', () => {
  const access: Access = { ...ROLE_TEMPLATES.owner, projects: ['site'] };
  const [fresh, moved, elsewhere] = ['site', 'site', 'app'].map((project) => ({
    ...{ ...makePlanPayment({ project }), label: 'Launch' },
    reason: 'noProject' as const,
  }));
  assert.ok(fresh !== undefined && moved !== undefined && elsewhere !== undefined);
  const plan = makeEmptyPlan({ unplaced: [fresh, { ...moved, log: [makeTermsLine('app', 0)] }, elsewhere] });
  const { unplaced = [] } = planSeen(plan, makeViewer(access));
  assert.deepEqual(
    [unplaced[0], unplaced.map(({ log }) => log?.map(({ summary }) => summary))],
    [fresh, [undefined, ['Payment changed']]],
  );
});

test('a line from when the payment was of no project of the plan is told once its next project is seen', () => {
  const placed = makePlanPayment({ log: [makeLogEntry('payment.assign', { summary: 'Payment changed: placed' })] });
  assert.deepEqual(
    [
      toldTo(['site'], placed),
      toldTo(['site'], makePlanPayment({ log: [...(placed.log ?? []), makeTermsLine('app', 1)] })),
    ],
    [
      [['Payment changed: placed', undefined]],
      [
        ['Payment changed', undefined],
        ['Payment changed', undefined],
      ],
    ],
  );
});

/** A payment moved to another project, as one who sees only that project opens it. */
async function movedPayment() {
  const money = twoProjects(await loadedPayments());
  const opened = { id: 'PL-1', rights: OWNERS_RIGHTS } as const;
  const moved = await money.change({ ...opened, seen: 0 }, { terms: makeNewTerms() }, termsChange());
  return { money, narrow: { ...opened, seen: 1, rights: rightsOn([moved.project]) } };
}

test('a save by one who does not see where the payment came from answers the same narrowed history', async () => {
  const { money, narrow } = await movedPayment();
  const saved = await money.change(narrow, { terms: { title: 'Phase two' } }, termsChange());
  assert.deepEqual(
    saved.log?.map(({ summary, before }) => [summary, before?.step]),
    [
      ['Payment changed', undefined],
      ['Payment changed: title «Launch, part 1» → «Phase two»', 1],
    ],
  );
});

test('a restore to a project its person does not see is refused without naming it', async () => {
  const { money, narrow } = await movedPayment();
  await assert.rejects(money.change(narrow, { step: 0 }, termsChange('payment.restore')), {
    message: 'the plan has no such project',
  });
});

test('#815 AC1: a line whose words are not told still names the agent that made it, and none where a person did', () => {
  const [first, second, ...rest] = makeMovedPayment().log ?? [];
  assert.ok(first !== undefined && second !== undefined);
  const payment = makePlanPayment({ log: [{ ...first, agent: 'Agent' }, second, ...rest] });
  const access: Access = { ...ROLE_TEMPLATES.owner, projects: ['site'] };
  const [seen] = planSeen(makeEmptyPlan({ payments: [payment] }), makeViewer(access)).payments ?? [];
  assert.deepEqual(seen?.log?.slice(0, 2), [
    makeLogEntry('payment.edit', { summary: 'Payment changed', closed: true, agent: 'Agent' }),
    makeLogEntry('payment.edit', { summary: 'Payment changed', closed: true }),
  ]);
});
