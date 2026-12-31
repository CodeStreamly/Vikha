// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save of a record of a project somebody does not see is answered as one of a record there is not: the same words and
 * the same status, on the page and by an agent.
 *
 * @remarks
 * Dana may do everything on the one project named; the workspace is `test/oneRight.ts`'s. An answer that names the
 * record is read with `ID` in the name's place.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeDecisionChange } from '../decisions.ts';
import { makeLogEntry } from '../factories.ts';
import { receiptChange, termsChange } from '../moneyServices.ts';
import { makePaymentSent, standingChange } from '../openPayments.ts';
import { answeredWithin, KEPT_RECEIPT, type Work } from '../oneRight.ts';
import { makeTaskAdding, makeTaskChanging } from '../ownTasks.ts';
import { makePlanCost } from '../planning.ts';
import { makeProjectChange } from '../projects.ts';

/** What is asked of a record by its id. */
type Asked = (id: string) => Work;

/** What both doors answer to this work asked of the record that is hidden and of the one there is not. */
async function bothAnswers(project: string, ids: readonly [string, string], work: Asked): Promise<unknown[]> {
  const read = async (id: string): Promise<unknown> => {
    const answers = JSON.stringify(await answeredWithin(project, work(id)));
    return JSON.parse(answers.replaceAll(id, 'ID'));
  };
  return [await read(ids[0]), await read(ids[1])];
}

/** What a tool says of a task, a problem or a project it does not find. */
const NOT_THERE = 'Nothing called «ID» is there, or it may not be seen';

/** The answers to both, the same ones. */
const twice = (page: string, tool: string) => [
  [[404, page], tool],
  [[404, page], tool],
];

/** What is asked of a task. */
const OF_TASK: Readonly<Record<string, Asked>> = {
  change: (id) => ({
    page: [`/api/tasks/${id}`, makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' })],
    tool: ['change_task', { task: id, title: 'Pay' }],
  }),
  comment: (id) => ({
    page: [`/api/tasks/${id}/comments`, { text: 'Ready?' }],
    tool: ['comment_task', { task: id, text: 'Ready?' }],
  }),
};

test.each(Object.entries(OF_TASK))('a %s of a hidden task is answered as one of no task', async (_what, work) => {
  assert.deepEqual(
    await bothAnswers('acmewebsite', ['HARB-2', 'HARB-9'], work),
    twice('no task or project ID on the chart', 'No task or project «ID» among those that may be seen'),
  );
});

test('a mark of a hidden task, and a check of a hidden project, are answered as those of none', async () => {
  const mark: Asked = (id) => {
    const marked = { mark: 'shared', on: true };
    return {
      page: ['/api/problems/marks', { mark: { key: id, ...marked }, change: makeDecisionChange('item.mark') }],
      tool: ['mark_task', { task: id, ...marked }],
    };
  };
  const check: Asked = (id) => {
    const about = { rule: 'overdue', project: id };
    return {
      page: ['/api/problems/checks', { check: about, change: makeDecisionChange('check.off') }],
      tool: ['switch_check', { ...about, to: 'off' }],
    };
  };
  assert.deepEqual(
    [
      await bothAnswers('acmewebsite', ['HARB-2', 'HARB-9'], mark),
      await bothAnswers('acmewebsite', ['harbor', 'nowhere'], check),
    ],
    ['task', 'project'].map((what) => twice(`no ${what} ID on the chart`, NOT_THERE)),
  );
});

test('a hidden project is changed, and given a task, as one there is not', async () => {
  const project = { deadline: '2027-03-01' };
  const change: Asked = (id) => ({
    page: [`/api/projects/${id}`, { project, seen: 1, change: makeProjectChange() }],
    tool: ['change_project', { project: id, ...project }],
  });
  const task: Asked = (id) => ({
    page: ['/api/tasks', makeTaskAdding({ project: id })],
    tool: ['create_task', { project: id, type: 'task', title: 'Basket' }],
  });
  const untold = 'No project, or more than one, is called «ID». Those that keep their tasks in Vikha: none';
  assert.deepEqual(
    [
      await bothAnswers('acmewebsite', ['harbor', 'nowhere'], change),
      await bothAnswers('acmewebsite', ['harbor', 'nowhere'], task),
    ],
    [
      twice('no project ID on the chart', 'No project «ID» among those that may be seen'),
      twice('no task or project ID on the chart', untold),
    ],
  );
});

test('a hidden payment is changed, and its money taken off, as one there is not', async () => {
  const { date, amount } = KEPT_RECEIPT;
  const terms: Asked = (id) => ({
    page: [`/api/payments/${id}`, { payment: { amount: 900 }, seen: 0, change: termsChange() }],
    tool: ['change_payment', { payment: id, amount: 900 }],
  });
  const receipt: Asked = (id) => ({
    page: [`/api/payments/${id}`, { payment: { received: [] }, seen: 0, change: receiptChange('receipt.delete') }],
    tool: ['remove_receipt', { payment: id, receipt: { date, amount } }],
  });
  const untold = twice('no payment ID on the chart', 'No payment «ID» among those that may be seen');
  assert.deepEqual(
    [await bothAnswers('harbor', ['PL-1', 'PL-9'], terms), await bothAnswers('harbor', ['PL-1', 'PL-9'], receipt)],
    [untold, untold],
  );
});

test('#564: a hidden payment is taken out, and one is added to a hidden project, as to those there are not', async () => {
  const out: Asked = (id) => ({
    page: [
      `/api/payments/${id}`,
      { payment: { out: { kind: 'mistake' } }, seen: 0, change: { ...standingChange('payment.out'), summary: '' } },
    ],
    tool: ['take_out_payment', { payment: id, kind: 'mistake' }],
  });
  const add: Asked = (project) => {
    const payment = makePaymentSent({ project });
    return {
      page: ['/api/payments', { payment, change: { ...standingChange('payment.add'), summary: '' } }],
      tool: ['add_payment', { ...payment }],
    };
  };
  const noProject = [[422, 'the plan has no such project'], 'the plan has no such project'];
  assert.deepEqual(
    [await bothAnswers('harbor', ['PL-1', 'PL-9'], out), await bothAnswers('harbor', ['acmewebsite', 'nowhere'], add)],
    [twice('no payment ID on the chart', 'No payment «ID» among those that may be seen'), [noProject, noProject]],
  );
});

test('a hidden procurement moved to a project one sees is answered as one there is not', async () => {
  const change = { action: 'cost.edit', by: 'dev-1', comment: 'agreed', summary: 'told by the page' };
  const work: Asked = (id) => {
    const cost = makePlanCost({ id, project: 'harbor', log: [makeLogEntry('cost.add' as const)] });
    return { page: ['/api/costs', { cost, change }], tool: ['change_cost', { cost: id, project: 'harbor' }] };
  };
  assert.deepEqual(
    await bothAnswers('harbor', ['CO-001', 'CO-009'], work),
    twice('no procurement ID on the chart', 'No procurement «ID» among those that may be seen'),
  );
});
