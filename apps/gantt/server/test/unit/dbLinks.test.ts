// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The links of a workspace's tasks as its store reads and writes them: one query for all of them, and only where they
 * differ from what the server holds; a link made, taken away or put back beside the lines that tell it.
 *
 * @remarks
 * The database is a script here; the real one is in `test/integration/links.test.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { TaskMaking } from '../../src/application/ports.ts';
import type { KeptLink } from '../../src/domain/keptLinks.ts';
import type { TasksWritten } from '../../src/domain/ownTasks.ts';
import { makeKeptLink, makeLinkLine, makeLinksWritten } from '../links.ts';
import { makeMoved, makeOwnTask } from '../ownTasks.ts';
import { AT_ACME, makeLinkLineRow, makeLinkRow, makeMoveRow, scriptedTasks } from '../scriptedTasks.ts';

/** A link of the two tasks as its row tells it. */
const makeTold = (over: Partial<KeptLink> = {}): KeptLink =>
  makeKeptLink({ from: 'HARB-2', to: 'HARB-1', at: '2026-12-02T10:00', ...over });

/** What a change of the first task keeps that changes no task. */
const makeWritten = (over: Partial<TasksWritten>): TasksWritten => ({
  ...{ about: 'HARB-1', tasks: [], lines: [] },
  ...over,
});

/** What a statement that changes something begins with, and the table it changes. */
const WRITE = /^(?:insert into|update|delete from) "?\w+"?/iu;

/** The statements that change something, each up to the table it changes, with its values but the workspace's id. */
function written(asked: ReturnType<typeof scriptedTasks>['asked']): unknown[] {
  const scope = asked.find(({ text }) => text.includes('FROM workspaces'))?.values[0];
  return asked.flatMap(({ text, values }) => {
    const write = WRITE.exec(text)?.[0];
    return write === undefined ? [] : [[write, values.filter((value) => value !== scope)]];
  });
}

test('the links are told in the order they were made, by the keys their tasks have now, without those taken away', async () => {
  const links = [
    makeLinkRow({ id: 'link-3', place: '10', kind: 'related', to_task_id: null, to_key: 'AC-1' }),
    makeLinkRow({ id: 'link-2', place: '9', made_by: null, made_at: null, from_task_id: null, from_key: 'AC-7' }),
    makeLinkRow({ made_agent: 'Claude' }),
    makeLinkRow({ id: 'link-5', place: '11', kind: 'related', from_task_id: null, from_key: 'AC-9' }),
    makeLinkRow({ id: 'link-6', place: '12', to_task_id: null, to_key: 'AC-3' }),
    makeLinkRow({ id: 'link-4', place: '2', removed_at: '2026-12-03 09:00:00' }),
  ];
  const { links: told } = await scriptedTasks({ links }).store.all();
  assert.deepEqual(told, [
    makeTold({ agent: 'Claude' }),
    makeTold({ id: 'link-2', from: 'AC-7', by: null, at: null }),
    makeTold({ id: 'link-3', kind: 'related', to: 'AC-1' }),
    makeTold({ id: 'link-5', kind: 'related', from: 'AC-9' }),
    makeTold({ id: 'link-6', to: 'AC-3' }),
  ]);
});

test('all the links are read with one query, and none is read again while nothing of them changed', async () => {
  const links = Array.from({ length: 20 }, (_, n) => makeLinkRow({ id: `link-${String(n)}`, place: String(n) }));
  const { store, asked } = scriptedTasks({ links });
  const read = (): number => asked.filter(({ text }) => text.includes('from "kept_links"')).length;
  await store.all();
  const first = read();
  const { links: again } = await store.all();
  assert.deepEqual([first, read(), again.length], [1, 1, 20]);
});

test('a line of a history about a link says where the other task stood, in a field of its own', async () => {
  const stood = { type: 'bug', project: 'pier' };
  const removed = makeLinkLineRow({ was: 'HARB-2', becomes: null, link_name: 'goes with', link_side: 'to' });
  const lines = [
    makeMoveRow(),
    { ...removed, stood, agent: 'Claude' },
    makeLinkLineRow({ stood: { tracker: true } }),
    makeLinkLineRow(),
  ];
  const [task] = (await scriptedTasks({ lines }).store.all()).tasks;
  const told = { kind: 'related', at: '2026-12-02T10:00' };
  const gone = { ...told, name: 'goes with', ...({ side: 'to', from: 'HARB-2', to: null } as const) };
  assert.deepEqual(task?.history, [
    makeMoved('todo', 'progress', '2026-12-02T10:00'),
    makeLinkLine({ ...gone, stood, agent: 'Claude' }),
    makeLinkLine({ ...told, to: 'AC-1', stood: { tracker: true } }),
    makeLinkLine({ ...told, to: 'AC-1', stood: null }),
  ]);
});

test('a change is told the links there are, and one that was taken away by its id alone', async () => {
  const gone = makeLinkRow({ id: 'link-2', place: '2', removed_at: '2026-12-03 09:00:00' });
  const told: unknown[] = [];
  await scriptedTasks({ links: [makeLinkRow(), gone] }).store.change(({ links, linkGone }) => {
    told.push(links, linkGone('link-1'), linkGone('link-2'), linkGone('link-3'));
    return makeWritten({});
  }, AT_ACME);
  assert.deepEqual(told, [[makeTold()], undefined, makeTold({ id: 'link-2' }), undefined]);
});

test('a link taken away says by whom, when and with which agent, one put back none of it, and both go before a new one', async () => {
  const { store, asked } = scriptedTasks({ links: [makeLinkRow()] });
  const removed = [
    { id: 'link-1', by: 'dev-1', at: '2026-12-03T14:05' },
    { id: 'link-8', by: null, at: '2026-12-03T14:06', agent: 'Claude' },
  ];
  const links = makeLinksWritten({ made: [makeTold({ id: 'link-5' })], removed, back: ['link-9'] });
  await store.change(() => makeWritten({ links }), AT_ACME);
  const [takenAway, ...rest] = written(asked);
  const times = ['2026-12-03T14:05', '2026-12-03T14:06'];
  assert.deepEqual(takenAway, ['UPDATE kept_links', [['link-1', 'link-8'], ['dev-1', null], [null, 'Claude'], times]]);
  assert.deepEqual(rest, [
    ['UPDATE kept_links', [['link-9']]],
    [
      'insert into "kept_links"',
      ['link-5', 'startAfterEnd', 'task-2', null, 'task-1', null, 'pm-1', null, '2026-12-02T10:00'],
    ],
  ]);
});

test('links made are kept by the ids of their tasks, with their lines, and no task is written but for its last change', async () => {
  const { store, asked } = scriptedTasks();
  const other = makeTold({ id: 'link-6', from: 'AC-1', by: null, at: null });
  const lines = [
    { key: 'HARB-2', change: makeLinkLine({ link: 'link-5', to: 'HARB-1' }) },
    { key: 'HARB-1', change: makeLinkLine({ link: 'link-6', side: 'to', to: 'AC-1', stood: null }) },
  ];
  const links = makeLinksWritten({ made: [makeTold({ id: 'link-5', agent: 'Claude' }), other] });
  await store.change(() => makeWritten({ lines, links }), AT_ACME);
  const who = ['pm-1', null, '2026-12-03T14:05', null];
  const [kept, logged, touched] = written(asked);
  assert.deepEqual(kept, [
    'insert into "kept_links"',
    [
      ...['link-5', 'startAfterEnd', 'task-2', null, 'task-1', null, 'pm-1', 'Claude', '2026-12-02T10:00'],
      ...['link-6', 'startAfterEnd', null, 'AC-1', 'task-1', null, null, null, null],
    ],
  ]);
  assert.deepEqual(logged, [
    'insert into "task_log"',
    [
      ...['task-2', 'link', 'null', '"HARB-1"', null, null, ...who],
      ...['link-5', 'startAfterEnd', null, 'from', '{"type":"task","project":"harbor"}'],
      ...['task-1', 'link', 'null', '"AC-1"', null, null, ...who],
      ...['link-6', 'startAfterEnd', null, 'to', null],
    ],
  ]);
  assert.deepEqual(touched, ['UPDATE tasks', ['2026-12-03T14:05', ['task-2', 'task-1']]]);
});

test('a task kept whole is not written once more for its line, which its link to another task leaves for that one alone', async () => {
  const { store, asked } = scriptedTasks();
  const lines = ['HARB-1', 'HARB-2'].map((key) => ({ key, change: makeLinkLine({ link: 'link-5' }) }));
  await store.change(() => makeWritten({ tasks: [makeOwnTask('HARB-1')], lines: lines.slice(0, 1) }), AT_ACME);
  await store.change(() => makeWritten({ tasks: [makeOwnTask('HARB-1')], lines }), AT_ACME);
  const touched = written(asked).filter((write) => JSON.stringify(write).startsWith('["UPDATE tasks"'));
  assert.deepEqual(touched, [['UPDATE tasks', ['2026-12-03T14:05', ['task-2']]]]);
});

test('a task made with a link of its own is linked under its own new row', async () => {
  const { store, asked } = scriptedTasks();
  const make: TaskMaking['make'] = (_, key, fresh) =>
    makeWritten({
      tasks: [makeOwnTask(key)],
      links: makeLinksWritten({ made: [makeKeptLink({ id: fresh(), from: 'HARB-2', to: key })] }),
    });
  await store.make({ keys: AT_ACME, project: () => 'harbor', make, asked: null });
  const [task] = asked.find(({ text }) => text.startsWith('insert into "tasks"'))?.values ?? [];
  const link = asked.find(({ text }) => text.startsWith('insert into "kept_links"'))?.values ?? [];
  assert.deepEqual(link.slice(1, 6), ['startAfterEnd', 'task-2', null, task, null]);
});

test('a change that says nothing writes nothing, and neither does one of no link', async () => {
  const { store, asked } = scriptedTasks();
  await store.change(() => makeWritten({}), AT_ACME);
  await store.change(() => makeWritten({ links: makeLinksWritten() }), AT_ACME);
  assert.deepEqual(written(asked), []);
});
