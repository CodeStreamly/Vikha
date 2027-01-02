// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The changes of the lists the tasks stand in and of the days of their work: a priority added, changed, put elsewhere
 * in the order; a status, a type or a priority removed, its tasks given another one; a project given its priorities;
 * the day a task's work began said by hand, in the workspace of `test/oneRight.ts`.
 */
import { USUAL_PRIORITIES, USUAL_WORK, type PriorityAsked, type WorkAsked } from '@vikha/domain';
import type { Named, Prepared } from './changingWorks.ts';
import { makeTaskChanging } from './ownTasks.ts';
import {
  makeChoice,
  makePriority,
  makePriorityAdded,
  makePriorityEdited,
  makePriorityGiven,
  makePriorityMoved,
  makePriorityRemoved,
} from './priorities.ts';
import { makeGiveBody } from './ranking.ts';
import { taskAskerBy } from './savers.ts';
import { makeStatusRemoved, makeTypeRemoved, statusCalled, typeCalled } from './work.ts';

/** What the page sends to change the lists. */
const listSent = (change: PriorityAsked | WorkAsked): Prepared['page'] => [
  '/api/workspace/work',
  { change, comment: 'agreed' },
];

/** The priority a task gets that is made with none said. */
const [NORMAL = makePriority()] = USUAL_PRIORITIES.priorities.filter(({ id }) => id === USUAL_PRIORITIES.priority);

/** «Checkout», not started, moved to this status before. */
const movedTo =
  (state: string): NonNullable<Prepared['before']> =>
  ({ tasks }) =>
    tasks.change(taskAskerBy('dev-1'), 'HARB-2', makeTaskChanging({ state: 'todo' }, { state }));

/** The workspace's priorities added to, changed and put in another order. */
function prioritiesKept(): readonly Named[] {
  const [order, seen] = [
    ['low', 'high', 'normal'],
    ['high', 'normal', 'low'],
  ];
  return [
    [
      'a priority added',
      { page: listSent(makePriorityAdded()), tool: ['add_priority', { name: 'Later', color: 'blue' }] },
    ],
    [
      'a priority changed',
      {
        page: listSent(makePriorityEdited(NORMAL, { name: 'Usual' })),
        tool: ['change_priority', { priority: 'normal', name: 'Usual' }],
      },
    ],
    [
      'the priorities put in order',
      { page: listSent(makePriorityMoved(order, { seen })), tool: ['order_priorities', { order }] },
    ],
  ];
}

/** A status, a type and a priority removed, the tasks that had it given another one. */
function removalWorks(): readonly Named[] {
  const [review, task] = [statusCalled(USUAL_WORK, 'review'), typeCalled(USUAL_WORK, 'task')];
  return [
    [
      'a status removed, its tasks given another one,',
      {
        before: movedTo('review'),
        page: listSent(makeStatusRemoved(review, 'progress')),
        tool: ['remove_status', { status: 'review', to: 'progress' }],
      },
    ],
    [
      'a type removed, its tasks given another one,',
      { page: listSent(makeTypeRemoved(task, 'bug')), tool: ['remove_type', { type: 'task', to: 'bug' }] },
    ],
    [
      'a priority removed, its tasks given another one,',
      {
        page: listSent(makePriorityRemoved({ was: NORMAL, to: 'low', n: 1 })),
        tool: ['remove_priority', { priority: 'normal', to: 'low' }],
      },
    ],
  ];
}

/** «Harbor» given `high` and `low`, its one task of `normal` taking `low`. */
export function givenWork(): Prepared {
  const moves = [{ from: 'normal', to: 'low' }];
  const given = makePriorityGiven({ priorities: makeChoice(), moves: moves.map((move) => ({ ...move, n: 1 })) });
  return {
    page: ['/api/projects/harbor', makeGiveBody(given)],
    tool: ['choose_priorities', { project: 'Harbor', priorities: ['high', 'low'], first: 'low', moves }],
  };
}

/** The day the work of a task began, its work under way, said by hand. */
function beginningWork(): Prepared {
  const began = '2026-10-05';
  return {
    before: movedTo('progress'),
    page: ['/api/tasks/HARB-2', makeTaskChanging({ began: '2026-12-03' }, { began })],
    tool: ['change_task', { task: 'HARB-2', began }],
  };
}

/** The changes of the lists, of what a project chose of them, and of a day of a task's work. */
export function rankingWorks(): readonly Named[] {
  return [
    ...prioritiesKept(),
    ...removalWorks(),
    ['a project given its priorities', givenWork()],
    ['the day a task’s work began said', beginningWork()],
  ];
}
