// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks a demo's studio keeps in Vikha, put in through the use case the page calls: each by its person, its project
 * and the task over it found by their names, with what is said on it, where it went on to and the true days of its work;
 * and the links between them.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { DemoContent, DemoTaskAsked } from '../../src/application/ports.ts';
import { openExample } from '../copying.ts';
import { makeAsked } from '../ownProjects.ts';
import { makeTaskAdding } from '../ownTasks.ts';

/** A task of «Harbor» by its name, made by pm-1, with nothing said on it, unless told otherwise. */
function makeStudioTask(task: Partial<DemoTaskAsked['task']>, over: Partial<DemoTaskAsked> = {}): DemoTaskAsked {
  return { by: 'pm-1', task: makeTaskAdding({ project: 'Harbor', ...task }).task, said: [], moved: null, ...over };
}

/** A milestone, a task under it talked over and moved on, and one beside them. */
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
  makeStudioTask({ title: 'Words' }, { by: 'dev-1' }),
];

/** «Form» that waits for the end of «Words», as dev-1 said, and «Words» that came from it, as pm-1 did. */
const makeStudioLinks = (): DemoContent['links'] => [
  { by: 'dev-1', kind: 'startAfterEnd', from: 'Form', to: 'Words' },
  { by: 'pm-1', kind: 'cameFrom', from: 'Words', to: 'Form' },
];

test('the demo’s own tasks stand under the one they name, and one another waits for holds it', async () => {
  const { copy } = await openExample({ owned: [makeAsked()], tasks: makeStudioTasks, links: makeStudioLinks() });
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

test('the links of the demo are made once its tasks are, each by who says it, with a line in both histories', async () => {
  const { ownTasks } = await openExample({ owned: [makeAsked()], tasks: makeStudioTasks, links: makeStudioLinks() });
  const { links, tasks } = await ownTasks.all();
  assert.deepEqual(
    links.map(({ kind, from, to, by }) => [kind, from, to, by]),
    [
      ['startAfterEnd', 'HARB-2', 'HARB-3', 'dev-1'],
      ['cameFrom', 'HARB-3', 'HARB-2', 'pm-1'],
    ],
  );
  const lines = tasks.map(({ key, history }) => [
    key,
    history.flatMap((one) => (one.field === 'link' ? [one.to] : [])),
  ]);
  assert.deepEqual(lines, [
    ['HARB-1', []],
    ['HARB-2', ['HARB-3', 'HARB-3']],
    ['HARB-3', ['HARB-2', 'HARB-2']],
  ]);
});

test('a link of the demo is made to a task of the tracker too, called by its key', async () => {
  const links = [{ by: 'dev-1', kind: 'cameFrom', from: 'Words', to: 'AC-3' }];
  const { copy } = await openExample({ owned: [makeAsked()], tasks: makeStudioTasks, links });
  const made = (await copy.parts().plans.last()).plan.links.filter(({ tracker }) => tracker !== true);
  assert.deepEqual(
    made.map(({ kind, from, to, by }) => [kind, from, to, by]),
    [['cameFrom', 'HARB-3', 'AC-3', 'dev-1']],
  );
});

test('a link of the demo to a task it does not have fails the making instead of being left out', async () => {
  const links = [{ by: 'pm-1', kind: 'related', from: 'Form', to: 'Nothing' }];
  const making = openExample({ owned: [makeAsked()], tasks: makeStudioTasks, links });
  await assert.rejects(making, { name: 'RefusedError', kind: 'gone' });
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
