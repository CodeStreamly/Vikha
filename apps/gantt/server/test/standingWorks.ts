// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The changes of what something was done to before: a payment assigned, taken out and put back, its terms and a
 * procurement brought back, a problem said not to be one; and those the page alone makes, in the workspace of
 * `test/oneRight.ts`.
 */
import { BY_ITSELF } from '../src/application/author.ts';
import type { Services } from '../src/interface/services.ts';
import { costSent, type Named, type Prepared } from './changingWorks.ts';
import { makeDecisionChange } from './decisions.ts';
import { makeLogEntry } from './factories.ts';
import { termsChange } from './moneyServices.ts';
import { standingChange } from './openPayments.ts';
import { makeTaskAdding } from './ownTasks.ts';
import { makePlanCost } from './planning.ts';
import { taskAskerBy } from './savers.ts';

/** The website, and a day by contract that is over. */
const LATE = { project: 'acmewebsite', dueByContract: '2026-11-10' };

/** The payment of no project assigned to the website, late there. */
const assigned = ({ money }: Services): Promise<unknown> =>
  money.change({ id: 'PL-3', seen: 0, ...BY_ITSELF }, { terms: LATE }, termsChange('payment.assign'));

/** The same payment taken out of the plan. */
async function takenOut(kept: Services): Promise<unknown> {
  await assigned(kept);
  const change = { ...standingChange('payment.out'), summary: '' };
  return kept.money.takeOut({ id: 'PL-3', seen: 1, ...BY_ITSELF }, 'wontCome', change);
}

/** The same payment called otherwise once it was assigned. */
async function retitled(kept: Services): Promise<unknown> {
  await assigned(kept);
  return kept.money.change({ id: 'PL-3', seen: 1, ...BY_ITSELF }, { terms: { title: 'Last part' } }, termsChange());
}

/** What the page sends about that payment, over this version of it. */
const sentOf = (seen: number, body: object): Prepared['page'] => ['/api/payments/PL-3', { seen, ...body }];

/** That payment as an agent names it, and what the page says of a step of it. */
const [PAYMENT, CHANGE] = ['PL-3', { by: 'dev-1', comment: 'agreed', summary: 'told by the page' }] as const;

/** That payment assigned, and then said not to have come. */
function assignedWorks(): readonly Named[] {
  return [
    [
      'a payment assigned, its name remembered,',
      {
        page: sentOf(0, { payment: LATE, remember: true, change: termsChange('payment.assign') }),
        tool: ['change_payment', { payment: PAYMENT, ...LATE, remember: true }],
      },
    ],
    [
      'late money said not to have come',
      {
        before: assigned,
        page: sentOf(1, { change: { ...CHANGE, action: 'payment.notCome' } }),
        tool: ['say_money_not_come', { payment: PAYMENT }],
      },
    ],
  ];
}

/** The changes of a payment that something happened to. */
export function paymentWorks(): readonly Named[] {
  return [
    ...assignedWorks(),
    [
      'a payment taken out',
      {
        before: assigned,
        page: sentOf(1, { payment: { out: { kind: 'wontCome' } }, change: { ...CHANGE, action: 'payment.out' } }),
        tool: ['take_out_payment', { payment: PAYMENT, kind: 'wontCome' }],
      },
    ],
    [
      'a payment put back',
      {
        before: takenOut,
        page: sentOf(2, { change: { ...CHANGE, action: 'payment.back' } }),
        tool: ['restore_payment', { payment: PAYMENT }],
      },
    ],
    [
      'the terms of a payment brought back',
      {
        before: retitled,
        page: sentOf(2, { step: 1, change: termsChange('payment.restore') }),
        tool: ['restore_payment', { payment: PAYMENT, step: 1 }],
      },
    ],
  ];
}

/** A procurement brought back, and a problem said not to be one. */
export function broughtWorks(): readonly Named[] {
  const cost = { id: 'CO-001', log: [makeLogEntry('cost.add' as const)] };
  const away = { action: 'cost.delete', by: 'dev-1', comment: 'agreed', summary: 'Deleted' } as const;
  const kept = makePlanCost({ ...cost, project: 'acmewebsite' });
  const problem = { id: 'overdue:HARB-3', facts: 'due=2026-12-01;status=To Do' };
  return [
    [
      'a procurement brought back',
      {
        before: ({ costs }) => costs.save(kept, away, BY_ITSELF),
        page: costSent('cost.restore', cost),
        tool: ['restore_cost', { cost: cost.id }],
      },
    ],
    [
      'a problem said not to be one',
      {
        before: ({ tasks }) => tasks.add(taskAskerBy('dev-1'), makeTaskAdding({ due: '2026-12-01' })),
        page: ['/api/problems', { problem, change: makeDecisionChange('problem.dismiss') }],
        tool: ['dismiss_problem', { problem: problem.id }],
      },
    ],
  ];
}

/** What the page alone saves: a note, and the settings everybody shares. */
export function pageWorks(): readonly (readonly [name: string, work: Pick<Prepared, 'page'>])[] {
  return [
    ['a note', { page: ['/api/notes', { person: 'pm-1', text: 'Likes a call' }, 'PUT'] }],
    ['the shared settings', { page: ['/api/settings', { settings: { blockedLimit: 5 }, version: null }, 'PUT'] }],
  ];
}
