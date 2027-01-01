// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's priorities over HTTP: one added, changed, moved or removed by who may change the workspace's settings
 * and sees everything that has one; the tasks of a removed one moved with their history; each refusal with its status,
 * its field and its kind, and nothing kept.
 *
 * @remarks
 * Dana signs in (`test/ranking.ts`), «dev-1» of the plan.
 */
import assert from 'node:assert/strict';
import { USUAL_PRIORITIES, USUAL_WORK, type WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import {
  makePriorityAdded,
  makePriorityEdited,
  makePriorityMoved,
  makePriorityRemoved,
  makeRanked,
} from '../priorities.ts';
import { ranked, rankedTasks, ranks, SETTING, statusesOf, wordless } from '../ranking.ts';
import { tasking } from '../tasking.ts';

const [HIGH, NORMAL, LOW] = USUAL_PRIORITIES.priorities;
assert.ok(HIGH !== undefined && NORMAL !== undefined && LOW !== undefined);

/** What the page is told of the priorities in this order, a new task getting this one. */
const answered = (priorities: readonly object[], priority = 'normal'): object => ({
  work: { ...USUAL_WORK, priorities, priority },
});

test('#808 AC1: a priority is added at the end, renamed, coloured and explained, and put first', async () => {
  const dana = await tasking(SETTING);
  const added = await ranks(dana, makePriorityAdded({ name: ' Later ' }));
  const later = { id: 'new-1', name: 'Later', color: 'blue', note: null } as const;
  const entry = { name: 'Critical', color: 'red', note: 'The shop cannot sell' } as const;
  const edited = await ranks(dana, makePriorityEdited(later, entry));
  const seen = ['high', 'normal', 'low', 'new-1'];
  const moved = await ranks(dana, makePriorityMoved(['new-1', 'high', 'normal', 'low'], { seen }));
  const critical = { id: 'new-1', ...entry };
  assert.deepEqual(
    [added, edited, moved],
    [
      [200, answered([HIGH, NORMAL, LOW, later])],
      [200, answered([HIGH, NORMAL, LOW, critical])],
      [200, answered([critical, HIGH, NORMAL, LOW])],
    ],
  );
  assert.deepEqual((await ranked(dana))['priorities'], [critical, HIGH, NORMAL, LOW]);
});

test('#808 AC1: a new task gets the one said to be first from then on, and those there are stay as they were', async () => {
  const dana = await tasking(SETTING);
  await rankedTasks(dana, null);
  const [status] = await ranks(dana, makePriorityEdited(LOW, { first: true }));
  await rankedTasks(dana, null);
  const { priority, tasks } = await ranked(dana);
  assert.deepEqual([status, priority, tasks], [200, 'low', { 'HARB-1': 'normal', 'HARB-2': 'low' }]);
});

test('#808 AC4: the tasks of a removed one get the one named, each with a line that keeps the names of that day', async () => {
  const dana = await tasking(SETTING);
  await ranks(dana, makePriorityAdded({ name: 'Critical' }));
  await rankedTasks(dana, 'new-1', 'low', 'new-1');
  const was = { id: 'new-1', name: 'Critical', color: 'blue', note: null } as const;
  const removed = await ranks(dana, makePriorityRemoved({ was, to: 'high', n: 2 }));
  const { tasks, history } = await ranked(dana);
  const change = { by: 'dev-1', at: 'now in Europe/Kyiv', comment: 'agreed' };
  const line = { field: 'priority', from: 'Critical', to: 'high', ...change };
  assert.deepEqual(
    [removed, tasks, history],
    [
      [200, answered([HIGH, NORMAL, LOW])],
      { 'HARB-1': 'high', 'HARB-2': 'low', 'HARB-3': 'high' },
      { 'HARB-1': [line], 'HARB-2': [], 'HARB-3': [line] },
    ],
  );
});

test('#808 AC5: a name or a note that may not be is refused at its field with its kind, and nothing is kept', async () => {
  const dana = await tasking(SETTING);
  const drafts = [{ name: ' ' }, { name: null }, { name: 'HIGH' }, { name: 'x'.repeat(41) }, { note: 'x'.repeat(201) }];
  const answers: [number, unknown][] = [];
  for (const draft of drafts) answers.push(await ranks(dana, makePriorityAdded(draft)));
  assert.deepEqual(answers, [
    [422, { error: 'It needs a name', field: 'name', kind: 'empty' }],
    [422, { error: 'It needs a name', field: 'name', kind: 'empty' }],
    [422, { error: 'Another priority has this name', field: 'name', kind: 'taken' }],
    [422, { error: 'A name is at most 40 characters long', field: 'name', kind: 'long' }],
    [422, { error: 'When to choose it takes at most 200 characters', field: 'note', kind: 'long' }],
  ]);
  assert.deepEqual((await ranked(dana))['priorities'], USUAL_PRIORITIES.priorities);
});

test('#808 AC5: the only one left stays, and one with tasks waits for where they go', async () => {
  const dana = await tasking(SETTING);
  await rankedTasks(dana, 'high', 'high');
  const used = await ranks(dana, makePriorityRemoved({ was: HIGH, to: null, n: 2 }));
  await ranks(dana, makePriorityRemoved({ was: HIGH, to: 'normal', n: 2 }));
  await ranks(dana, makePriorityRemoved({ was: LOW, to: 'normal' }));
  const last = await ranks(dana, makePriorityRemoved({ was: NORMAL, to: null, n: 2 }));
  assert.deepEqual(
    [used, last],
    [
      [422, { error: 'It has tasks (2): say which priority they get', kind: 'used', n: 2 }],
      [422, { error: 'It is the only priority: tasks need one', kind: 'last' }],
    ],
  );
  assert.deepEqual((await ranked(dana))['priorities'], [NORMAL]);
});

test('#808 AC5: a change made on what is another now is refused: the entry told as it is, the rest as changed', async () => {
  const dana = await tasking(SETTING);
  await rankedTasks(dana, 'high');
  const [gone, stale] = [
    { id: 'new-9', name: 'Gone', color: 'red', note: null },
    { ...HIGH, color: 'green' },
  ] as const;
  const answers = [
    await ranks(dana, makePriorityEdited(stale, { name: 'Now' })),
    await ranks(dana, makePriorityRemoved({ was: gone, to: 'high' })),
    await ranks(dana, makePriorityMoved(['low'], { seen: ['low', 'normal', 'high'] })),
    await ranks(dana, makePriorityRemoved({ was: HIGH, to: 'low', n: 3 })),
    await ranks(dana, makePriorityRemoved({ was: HIGH, to: 'new-9', n: 1 })),
  ];
  const changed = [409, { kind: 'changed' }];
  assert.deepEqual(answers.map(wordless), [
    [409, { conflict: true, now: HIGH }],
    [409, { conflict: true, now: null }],
    ...[changed, changed, changed],
  ]);
  assert.deepEqual((await ranked(dana))['tasks'], { 'HARB-1': 'high' });
});

test('#808 AC7: one who does not see everything that has a priority is refused before any task is read', async () => {
  const settings = { areas: { settings: 'edit' } } as const;
  const people: Partial<WorkspaceMember>[] = [
    { role: 'manager', access: { ...settings, projects: ['harbor'] } },
    { role: 'member' },
  ];
  const answers: [number, unknown][] = [];
  for (const one of people) {
    const dana = await tasking(one);
    answers.push([(await ranks(dana, makePriorityAdded()))[0], (await ranked(dana))['priorities']]);
  }
  assert.deepEqual(answers, [
    [403, USUAL_PRIORITIES.priorities],
    [403, USUAL_PRIORITIES.priorities],
  ]);
});

test('#808 AC7: the refusal of one who does not see every project says only that it is another’s to change', async () => {
  const dana = await tasking({ role: 'manager', access: { projects: ['harbor'], areas: { settings: 'edit' } } });
  const error = "Only a person who sees every project changes the workspace's settings";
  assert.deepEqual(await ranks(dana, makePriorityAdded()), [403, { error, kind: 'elsewhere' }]);
});

test('a body that changes no list is told what it is not', async () => {
  const [status, answer] = await ranks(await tasking(SETTING), { action: 'priority.add' });
  const { error } = z.object({ error: z.string() }).parse(answer);
  assert.equal(status, 400);
  assert.match(error, /^not a change of the statuses, types and priorities the chart sends: /u);
});

test('a change of another shape is refused before anything is read', async () => {
  const dana = await tasking(SETTING);
  const bodies = [
    { action: 'priority.add', entry: { name: 'Later', color: 'pink', note: null } },
    { action: 'priority.add', entry: { id: 'mine', name: 'Later', color: 'blue', note: null } },
    { action: 'priority.edit', entry: { name: 'Later', color: 'blue', note: null } },
    makePriorityMoved(['low', 'low']),
    makePriorityMoved(['']),
    makePriorityRemoved({ n: -1 }),
    { action: 'priority.remove', was: HIGH, to: 'low' },
  ];
  const statuses = await statusesOf(bodies, (body) => ranks(dana, body));
  assert.deepEqual(
    statuses,
    bodies.map(() => 400),
  );
  assert.deepEqual((await ranked(dana))['priorities'], makeRanked().priorities.slice(0, 3));
});
