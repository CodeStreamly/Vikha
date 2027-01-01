// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Each right to change something, on the page and by an agent: one whose role has that act alone may, and one whose role
 * has every other act may not.
 *
 * @remarks
 * Dana's role is every row's; the workspace is `test/oneRight.ts`'s.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeCardChange, makeCardSent } from '../cards.ts';
import { makeDecisionChange } from '../decisions.ts';
import { answeredByRight, answeredOnPage, answeredWith } from '../oneRight.ts';
import { makeAdding, makeAsked } from '../ownProjects.ts';
import { makeTaskAdding, makeTaskChanging } from '../ownTasks.ts';
import { makePriorityAdded } from '../priorities.ts';
import { makeProjectChange } from '../projects.ts';
import { makeStatusAdded } from '../work.ts';

/** What both doors answer to work that is done. */
const DONE = ['done', 'done'];

/** What both doors answer to work refused in the same words. */
const refused = (why: string) => [[403, why], why];

/** What both doors answer to work refused before it starts, each naming whose right is missing. */
const lacking = (does: string) => [
  [403, `You may not ${does} of this workspace`],
  `The person who allowed this client may not ${does} of this workspace`,
];

test('a project is made by the right to make a plan', async () => {
  const project = makeAsked({ name: 'Pier' });
  const answers = await answeredByRight(['plan.create'], {
    page: ['/api/projects', { project, change: makeAdding() }],
    tool: ['create_project', { name: 'Pier' }],
  });
  const why = 'Only someone who may make projects in this workspace makes one';
  assert.deepEqual(answers, [DONE, refused(why)]);
});

test('what a project is called is changed by the right to change its plan or the settings', async () => {
  const project = { deadline: '2027-03-01' };
  const answers = await answeredByRight(['plan.change', 'settings.change'], {
    page: ['/api/projects/harbor', { project, seen: 1, change: makeProjectChange() }],
    tool: ['change_project', { project: 'harbor', ...project }],
  });
  const why = [[403, 'You may not change what the projects are called'], lacking('edit the chart')[1]];
  assert.deepEqual(answers, [DONE, DONE, why]);
});

test('one who names no project is told so before what they send is read, of a project there is and of none', async () => {
  const answer = (id: string) => answeredOnPage(['plan.see'], [`/api/projects/${id}`, {}]);
  const why = [403, 'You may not change what the projects are called'];
  assert.deepEqual([await answer('harbor'), await answer('nowhere')], [why, why]);
});

test('a milestone is changed by the right to change the plan', async () => {
  const answers = await answeredByRight(['plan.change'], {
    page: ['/api/tasks/HARB-1', makeTaskChanging({ title: 'Launch' }, { title: 'Go live' })],
    tool: ['change_task', { task: 'HARB-1', title: 'Go live' }],
  });
  assert.deepEqual(answers, [DONE, refused('You may not change the milestones of this workspace')]);
});

test('a milestone is made by the right to change the plan', async () => {
  const answers = await answeredByRight(['plan.change'], {
    page: ['/api/tasks', makeTaskAdding({ kind: 'epic', title: 'Beta' })],
    tool: ['create_task', { project: 'harbor', type: 'epic', title: 'Beta' }],
  });
  assert.deepEqual(answers, [DONE, refused('You may not change the milestones of this workspace')]);
});

test('a task is made by the right to make tasks', async () => {
  const answers = await answeredByRight(['tasks.create'], {
    page: ['/api/tasks', makeTaskAdding({ title: 'Basket' })],
    tool: ['create_task', { project: 'harbor', type: 'task', title: 'Basket' }],
  });
  assert.deepEqual(answers, [DONE, refused('You may not change the tasks of this workspace')]);
});

test.each([
  ['changed', { title: 'Checkout' }, { title: 'Pay' }, { title: 'Pay' }],
  ['canceled', { state: 'todo' }, { state: 'canceled' }, { status: 'canceled' }],
] as const)('somebody else’s task is %s by the right to change tasks', async (_done, from, to, said) => {
  const answers = await answeredByRight(['tasks.change'], {
    page: ['/api/tasks/HARB-2', makeTaskChanging(from, to)],
    tool: ['change_task', { task: 'HARB-2', ...said }],
  });
  assert.deepEqual(answers, [DONE, refused('You may not change the tasks of this workspace')]);
});

test('a task is commented on, and marked for the checks, by the right to change tasks', async () => {
  const mark = { mark: 'shared', on: true };
  const [commented, marked] = [
    await answeredByRight(['tasks.change'], {
      page: ['/api/tasks/HARB-2/comments', { text: 'Ready?' }],
      tool: ['comment_task', { task: 'HARB-2', text: 'Ready?' }],
    }),
    await answeredByRight(['tasks.change'], {
      page: ['/api/problems/marks', { mark: { key: 'HARB-2', ...mark }, change: makeDecisionChange('item.mark') }],
      tool: ['mark_task', { task: 'HARB-2', ...mark }],
    }),
  ];
  const why = refused('You may not change the tasks of this workspace');
  assert.deepEqual({ commented, marked }, { commented: [DONE, why], marked: [DONE, why] });
});

test.each([
  ['chart', 'overdue', 'plan.change'],
  ['money', 'payOverdue', 'payments.change'],
] as const)('a check of the %s is switched off in a project by the right to change that', async (area, rule, right) => {
  const check = { rule, project: 'harbor' };
  const answers = await answeredByRight([right], {
    page: ['/api/problems/checks', { check, change: makeDecisionChange('check.off') }],
    tool: ['switch_check', { ...check, to: 'off' }],
  });
  assert.deepEqual(answers, [DONE, refused(`You may not edit the ${area}, so not decide about this`)]);
});

test('somebody else’s card is changed by the right to change people', async () => {
  const answers = await answeredByRight(['people.change'], {
    page: ['/api/people/pm-1/card', { seen: 0, card: makeCardSent(), change: makeCardChange() }],
    tool: ['change_person', { person: 'pm-1', chat: '@pat' }],
  });
  assert.deepEqual(answers, [DONE, lacking('edit the people')]);
});

/** Nothing of theirs, told to one who does not see every task what the lists hold. */
const ELSEWHERE = "Only a person who sees every project changes the workspace's settings";

test('the lists of the workspace are changed by the right to change the settings, and to see what stands in them', async () => {
  const adding = {
    page: ['/api/workspace/work', { change: makeStatusAdded(), comment: '' }],
    tool: ['add_status', { name: 'Testing', means: 'progress' }],
  } as const;
  const answers = await answeredByRight(['settings.change'], adding);
  assert.deepEqual(answers, [refused(ELSEWHERE), lacking('edit the settings')]);
  assert.deepEqual(await answeredWith(['settings.change', 'plan.see'], adding), DONE);
});

test('the priorities are changed by the right to change the settings, and to see the tasks and the issues', async () => {
  const adding = {
    page: ['/api/workspace/work', { change: makePriorityAdded(), comment: '' }],
    tool: ['add_priority', { name: 'Later', color: 'blue' }],
  } as const;
  assert.deepEqual(await answeredWith(['settings.change', 'plan.see'], adding), refused(ELSEWHERE));
  assert.deepEqual(await answeredWith(['settings.change', 'risks.see'], adding), refused(ELSEWHERE));
  assert.deepEqual(await answeredWith(['settings.change', 'plan.see', 'risks.see'], adding), DONE);
});

test('#808 AC7: a project is given its priorities by the rights to change its plan, everybody’s tasks and its issues', async () => {
  const change = { action: 'priority.give', by: 'dev-1', comment: 'agreed', summary: '' };
  const giving = {
    page: ['/api/projects/harbor', { project: { priorities: null }, seen: null, moves: [], change }],
    tool: ['choose_priorities', { project: 'harbor', priorities: null }],
  } as const;
  const lacks = lacking('change the priorities of a project');
  assert.deepEqual(await answeredWith(['tasks.change', 'risks.change'], giving), [
    [403, 'You may not change what the projects are called'],
    lacks[1],
  ]);
  assert.deepEqual(await answeredWith(['plan.change', 'risks.change'], giving), lacks);
  assert.deepEqual(await answeredWith(['plan.change', 'tasks.change'], giving), lacks);
  assert.deepEqual(await answeredWith(['plan.change', 'tasks.change', 'risks.change'], giving), DONE);
});
