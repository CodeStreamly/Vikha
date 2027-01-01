// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks a demo's studio keeps in Vikha, put in through the use case the page calls: each by its person, its project
 * and the tasks it names found by their names, with what is said on it, where it went on to and the true days of its work.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { DemoTaskAsked } from '../../src/application/ports.ts';
import { openExample } from '../copying.ts';
import { makeAsked } from '../ownProjects.ts';
import { makeTaskAdding } from '../ownTasks.ts';

/** A task of «Harbor» by its name, made by pm-1, with nothing said on it, unless told otherwise. */
function makeStudioTask(task: Partial<DemoTaskAsked['task']>, over: Partial<DemoTaskAsked> = {}): DemoTaskAsked {
  return { by: 'pm-1', task: makeTaskAdding({ project: 'Harbor', ...task }).task, said: [], moved: null, ...over };
}

/** A milestone, a task under it talked over and moved on, and one that holds that one up. */
const makeStudioTasks = (): DemoTaskAsked[] => [
  makeStudioTask({ title: 'Launch', kind: 'epic' }),
  makeStudioTask(
    { title: 'Form', parent: 'Launch' },
    {
      said: [
        { by: 'dev-1', text: 'Which fields?' },
        { by: 'pm-1', text: 'A name and a phone' },
        { by: 'dev-1', text: 'Good' },
      ],
      moved: { state: 'progress', comment: 'Agreed' },
    },
  ),
  makeStudioTask({ title: 'Words', blocks: ['Form'] }, { by: 'dev-1' }),
];

test('the demo’s own tasks stand under and block the ones they name, and each says who made it', async () => {
  const { copy } = await openExample({ owned: [makeAsked()], tasks: makeStudioTasks });
  const { items } = (await copy.parts().plans.last()).plan;
  assert.deepEqual(
    items
      .filter(({ project }) => project === 'harbor')
      .map(({ key, title, parent, blocks, state }) => [key, title, parent, blocks, state]),
    [
      ['HARB-1', 'Launch', null, [], 'todo'],
      ['HARB-2', 'Form', 'HARB-1', [], 'progress'],
      ['HARB-3', 'Words', null, ['HARB-2'], 'todo'],
    ],
  );
});

test('what is said on a task of the demo is one thread, and where it went on to is a line with its reason', async () => {
  const { copy } = await openExample({ owned: [makeAsked()], tasks: makeStudioTasks });
  const { items } = (await copy.parts().plans.last()).plan;
  const form = items.find(({ title }) => title === 'Form');
  assert.deepEqual(
    form?.comments?.map(({ id, by, text, to }) => [id, by, text, to]),
    [
      ['said-1', 'dev-1', 'Which fields?', undefined],
      ['said-2', 'pm-1', 'A name and a phone', 'said-1'],
      ['said-3', 'dev-1', 'Good', 'said-1'],
    ],
  );
  assert.deepEqual(
    form.history.map(({ field, from, to, by, comment }) => [field, from, to, by, comment]),
    [['status', 'To Do', 'In Progress', 'pm-1', 'Agreed']],
  );
});

test('AC4: the true days of a task of the demo are said by who made it, with the reason', async () => {
  const comment = 'Done before';
  const done = makeStudioTask(
    { title: 'Form', state: 'done' },
    { by: 'dev-1', days: { began: '2026-10-05', closed: '2026-10-09', comment } },
  );
  const { copy } = await openExample({ owned: [makeAsked()], tasks: () => [done] });
  const { items } = (await copy.parts().plans.last()).plan;
  const { began, closed, history = [] } = items.find(({ title }) => title === 'Form') ?? {};
  assert.deepEqual([began, closed], ['2026-10-05', '2026-10-09']);
  assert.deepEqual(
    history.map(({ field, to, by, comment: why }) => [field, to, by, why]),
    [
      ['began', '2026-10-05', 'dev-1', comment],
      ['closed', '2026-10-09', 'dev-1', comment],
    ],
  );
});
