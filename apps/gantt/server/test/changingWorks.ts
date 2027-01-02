// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Every kind of change a person makes to what the plan is drawn from, each as the page sends it and as an agent's tool
 * does, in the workspace of `test/oneRight.ts`.
 */
import type { CostAction, GanttCost, TimeOffAction } from '@vikha/domain';
import type { TimeOffSent } from '../src/domain/keepingTimeOff.ts';
import type { Services } from '../src/interface/services.ts';
import { makeCardChange, makeCardSent } from './cards.ts';
import { makeDecisionChange } from './decisions.ts';
import { makeAgentCost, makeAgentReceipt, makeLogEntry } from './factories.ts';
import { receiptChange, termsChange } from './moneyServices.ts';
import { KEPT_RECEIPT, WAITING_ID, type Work } from './oneRight.ts';
import { makePaymentSent, standingChange } from './openPayments.ts';
import { makeAdding, makeAsked } from './ownProjects.ts';
import { makeTaskAdding, makeTaskChanging } from './ownTasks.ts';
import { makePlanCost } from './planning.ts';
import { makeProjectChange } from './projects.ts';
import { makeSentTimeOff, makeTimeOffChange } from './timeOff.ts';
import { makeStatusAdded } from './work.ts';

/** A piece of work, and what was done in the workspace before it, if anything. */
export type Prepared = Work & { readonly before?: (kept: Services) => Promise<unknown> };

/** A change with the name it is told by. */
export type Named = readonly [name: string, work: Prepared];

/** The page's save of a procurement of the website. */
export function costSent(action: CostAction, over: Partial<GanttCost> = {}): Work['page'] {
  const change = { action, by: 'dev-1', comment: 'agreed', summary: 'told by the page' };
  return ['/api/costs', { cost: makePlanCost({ id: null, project: 'acmewebsite', ...over }), change }];
}

/** The page's step on the time off of pm-1 of this id, or on none yet. */
export function offSent(action: TimeOffAction, id: string | null, over: Partial<TimeOffSent> = {}): Work['page'] {
  const off = makeSentTimeOff({ person: 'pm-1', ...over });
  return ['/api/time-off', { id, seen: id === null ? 0 : 1, off, change: makeTimeOffChange(action) }];
}

/** «Checkout» said to have grown out of a task of the tracker, on the page alone and by an agent with the task. */
function linkMade(): Work {
  const link = { kind: 'cameFrom', from: 'HARB-2', to: 'AC-3' };
  return {
    page: ['/api/task-links', { link, comment: null }],
    tool: ['change_task', { task: 'HARB-2', links: { add: [{ ...link, from: 'self' }] } }],
  };
}

/** «Testing» added to the statuses. */
const statusAdded = (): Work => ({
  page: ['/api/workspace/work', { change: makeStatusAdded(), comment: '' }],
  tool: ['add_status', { name: 'Testing', means: 'progress' }],
});

/** The changes of the projects, the tasks and the lists they stand in. */
export function plannedWorks(): readonly Named[] {
  const [named, deadline] = [{ name: 'Pier' }, { deadline: '2027-03-01' }];
  const task = { project: 'harbor', type: 'task', title: 'Basket' };
  const comment = { text: 'Ready?' };
  return [
    [
      'a project made',
      {
        page: ['/api/projects', { project: makeAsked(named), change: makeAdding() }],
        tool: ['create_project', named],
      },
    ],
    [
      'a project changed',
      {
        page: ['/api/projects/harbor', { project: deadline, seen: 1, change: makeProjectChange() }],
        tool: ['change_project', { project: 'harbor', ...deadline }],
      },
    ],
    ['a task made', { page: ['/api/tasks', makeTaskAdding({ title: 'Basket' })], tool: ['create_task', task] }],
    [
      'a task changed',
      {
        page: ['/api/tasks/HARB-2', makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' })],
        tool: ['change_task', { task: 'HARB-2', title: 'Pay' }],
      },
    ],
    [
      'a task commented on',
      { page: ['/api/tasks/HARB-2/comments', comment], tool: ['comment_task', { task: 'HARB-2', ...comment }] },
    ],
    ['a link made', linkMade()],
    ['a status added', statusAdded()],
  ];
}

/** The tools that save a task and may be asked to answer in short. */
const SAVING_TASKS = ['create_task', 'change_task', 'comment_task'];

/** The changes of a task among these, the agent asking for the short answer. */
export function inShort(works: readonly Named[]): readonly Named[] {
  return works.flatMap(
    ([
      name,
      {
        tool: [tool, args],
        ...work
      },
    ]): readonly Named[] =>
      SAVING_TASKS.includes(tool)
        ? [[`${name}, told in short,`, { ...work, tool: [tool, { ...args, answer: 'short' }] }]]
        : [],
  );
}

/** The changes of the money. */
export function moneyWorks(): readonly Named[] {
  const { payment, date, amount } = makeAgentReceipt();
  const received = [KEPT_RECEIPT, { date, amount, rate: 1.15, rateSource: 'nbu' }];
  const { by, comment, ...cost } = makeAgentCost({ project: 'acmewebsite' });
  const said = { ...standingChange('payment.add'), by, comment, summary: '' };
  const held = { id: 'CO-001', log: [makeLogEntry('cost.add' as const)] };
  return [
    [
      'a receipt recorded',
      {
        page: ['/api/payments/PL-1', { payment: { received }, seen: 0, change: receiptChange('receipt.add') }],
        tool: ['record_receipt', { payment, date, amount }],
      },
    ],
    [
      'the terms of a payment changed',
      {
        page: ['/api/payments/PL-1', { payment: { amount: 900 }, seen: 0, change: termsChange() }],
        tool: ['change_payment', { payment: 'PL-1', amount: 900 }],
      },
    ],
    [
      'a payment added',
      {
        page: ['/api/payments', { payment: makePaymentSent(), change: said }],
        tool: ['add_payment', { ...makePaymentSent() }],
      },
    ],
    ['a procurement entered', { page: costSent('cost.add'), tool: ['record_cost', cost] }],
    [
      'a procurement changed',
      { page: costSent('cost.edit', { ...held, amount: 45 }), tool: ['change_cost', { cost: 'CO-001', amount: 45 }] },
    ],
    ['a procurement taken away', { page: costSent('cost.delete', held), tool: ['remove_cost', { cost: 'CO-001' }] }],
  ];
}

/** The changes of the people, and the decisions about the checks. */
export function peopleWorks(): readonly Named[] {
  const [mark, check] = [
    { mark: 'shared', on: true },
    { rule: 'overdue', project: 'harbor' },
  ];
  return [
    [
      'a card changed',
      {
        page: ['/api/people/pm-1/card', { seen: 0, card: makeCardSent(), change: makeCardChange() }],
        tool: ['change_person', { person: 'pm-1', chat: '@pat' }],
      },
    ],
    [
      'time off entered',
      { page: offSent('timeOff.add', null), tool: ['add_time_off', { person: 'pm-1', from: '2026-12-21' }] },
    ],
    [
      'time off answered',
      {
        page: offSent('timeOff.approve', WAITING_ID),
        tool: ['decide_time_off', { timeOff: WAITING_ID, decision: 'approve' }],
      },
    ],
    [
      'a task marked for the checks',
      {
        page: ['/api/problems/marks', { mark: { key: 'HARB-2', ...mark }, change: makeDecisionChange('item.mark') }],
        tool: ['mark_task', { task: 'HARB-2', ...mark }],
      },
    ],
    [
      'a check switched off',
      {
        page: ['/api/problems/checks', { check, change: makeDecisionChange('check.off') }],
        tool: ['switch_check', { ...check, to: 'off' }],
      },
    ],
  ];
}
