// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Which fields of a task a save changed, and which of them Vikha changed by itself. */
import assert from 'node:assert/strict';
import type { TaskChanging } from '@vikha/domain';
import { test } from 'vitest';
import { fieldsSaved } from '../../src/domain/fieldsSaved.ts';
import type { TasksHeld } from '../../src/domain/ownTasks.ts';
import { changedTask } from '../../src/domain/savingTasks.ts';
import {
  makeFamily,
  makeHeldTasks,
  makeMoved,
  makeOwnTask,
  makeTaskChanging,
  makeTaskSaver,
  makeWholeDraft,
} from '../ownTasks.ts';
import { makeKeptLink } from '../links.ts';
import { makeChoice } from '../priorities.ts';

/** What the save says it changed of this one of the tasks held, its key kept, when these fields are asked to be so. */
function saved(key: string, asked: TaskChanging['task'], held: TasksHeld = makeHeldTasks()): string[] {
  const written = changedTask(held, { ...makeTaskChanging({}, asked), key }, makeTaskSaver());
  return fieldsSaved({ held, written, asked }, key).map(({ field, isByVikha }) =>
    isByVikha ? `${field} by Vikha` : field,
  );
}

test.each<[string, string, TaskChanging['task'], string[]]>([
  [
    'its type and its status by the names a plan has for them, and the day its work began by Vikha',
    'ACME-2',
    { kind: 'bug', state: 'review' },
    ['type', 'status', 'began by Vikha'],
  ],
  ['what it stands under, and the milestone over it by Vikha', 'ACME-2', { parent: null }, ['parent', 'epic by Vikha']],
  ['both days of its work by Vikha', 'ACME-3', { state: 'done' }, ['status', 'began by Vikha', 'closed by Vikha']],
  [
    'the day it closed as asked, and the day it began by Vikha',
    'ACME-3',
    { state: 'done', closed: '2026-12-02' },
    ['status', 'began by Vikha', 'closed'],
  ],
  [
    'both days of its work as asked',
    'ACME-3',
    { state: 'done', began: '2026-12-01', closed: '2026-12-02' },
    ['status', 'began', 'closed'],
  ],
  [
    'the day it is blocked since by Vikha',
    'ACME-2',
    { state: 'blocked', blockedNote: 'Bank' },
    ['status', 'blockedNote', 'blockedSince by Vikha'],
  ],
  [
    'the hours left of one canceled before its start by Vikha',
    'ACME-3',
    { state: 'canceled', estimate: 8 },
    ['status', 'estimate', 'remaining by Vikha', 'closed by Vikha'],
  ],
  ['its own alone when the tasks under it go along', 'ACME-1', { project: 'pier' }, ['project']],
  ['nothing when it says what it said before', 'ACME-2', { title: 'Checkout', parent: 'ACME-1' }, []],
  ['who took it off the agents by Vikha', 'ACME-2', { agents: false }, ['agents', 'agentsBy by Vikha']],
])('AC2: a save says it changed %s', (_name, key, asked, told) => {
  assert.deepEqual(saved(key, asked), told);
});

test('AC2: what a new type has no place for is changed by Vikha, and a day closed before stays as it was', () => {
  const closed = { closed: '2026-12-02', agentsBy: null };
  const task = makeOwnTask('ACME-7', makeWholeDraft({ state: 'done', agents: null, ai: null, owner: null }), closed);
  assert.deepEqual(saved('ACME-7', { kind: 'epic', state: 'canceled' }, makeHeldTasks([task])), [
    ...['type', 'status', 'blockedNote by Vikha', 'priority by Vikha', 'labels by Vikha', 'estimate by Vikha'],
    ...['remaining by Vikha', 'criteria by Vikha', 'repo by Vikha', 'components by Vikha'],
  ]);
});

test('AC2: a sub-task under a task of another milestone says that one is over it, by Vikha', () => {
  const others = [makeOwnTask('ACME-4', { kind: 'epic' }), makeOwnTask('ACME-5', { parent: 'ACME-4' })];
  const beside = makeOwnTask('ACME-6', { parent: 'ACME-1' });
  const family = makeHeldTasks([...makeFamily(), ...others, beside]);
  assert.deepEqual(
    [saved('ACME-3', { parent: 'ACME-5' }, family), saved('ACME-3', { parent: 'ACME-6' }, family)],
    [['parent', 'epic by Vikha'], ['parent']],
  );
});

test('AC2: the hours left a canceled sub-task was shown with are no change when its work begins', () => {
  const off = { kind: 'subtask', parent: 'ACME-2', state: 'canceled', estimate: 8 };
  const family = makeHeldTasks([...makeFamily().slice(0, 2), makeOwnTask('ACME-3', off, { closed: '2026-12-02' })]);
  const told = ['status', 'estimateAt by Vikha', 'began by Vikha', 'closed by Vikha'];
  assert.deepEqual(saved('ACME-3', { state: 'progress' }, family), told);
});

test('AC2: the day a task that goes along closed is no change of the milestone it goes with', () => {
  const done = makeOwnTask('ACME-4', { parent: 'ACME-1', state: 'done' }, { closed: '2026-12-02' });
  assert.deepEqual(saved('ACME-1', { project: 'pier' }, makeHeldTasks([...makeFamily(), done])), ['project']);
});

test('AC2: the day a work began long ago is no change, and one counted by the day it closed moves with that', () => {
  const going = makeOwnTask('ACME-4', { state: 'progress' });
  const done = makeOwnTask('ACME-5', { state: 'done' }, { closed: '2026-12-03' });
  const moves = new Map([
    ['ACME-4', [makeMoved('todo', 'progress', '2026-12-02T09:00')]],
    ['ACME-5', [makeMoved('todo', 'done')]],
  ]);
  const held = { ...makeHeldTasks([going, done]), historyOf: (key: string) => moves.get(key) ?? [] };
  assert.deepEqual(
    [saved('ACME-4', { state: 'review' }, held), saved('ACME-5', { closed: '2026-12-02' }, held)],
    [['status'], ['began by Vikha', 'closed']],
  );
});

test('AC2: a move told in the same save of another task is no change of the days of this one', () => {
  const held = makeHeldTasks();
  const asked = { title: 'Payment' };
  const written = changedTask(held, { ...makeTaskChanging({}, asked), key: 'ACME-2' }, makeTaskSaver());
  const lines = [...written.lines, { key: 'ACME-3', change: makeMoved('todo', 'progress') }];
  assert.deepEqual(fieldsSaved({ held, written: { ...written, lines }, asked }, 'ACME-2'), [
    { field: 'title', isByVikha: false },
  ]);
});

test('AC2: a priority the project it goes to does not work with becomes the nearest there by Vikha', () => {
  const held = makeHeldTasks(makeFamily(), { choices: new Map([['pier', makeChoice()]]) });
  const asked = { project: 'pier', parent: null };
  assert.deepEqual(
    [saved('ACME-2', asked, held), saved('ACME-2', { ...asked, priority: 'high' }, held)],
    [
      ['project', 'parent', 'priority by Vikha', 'epic by Vikha'],
      ['project', 'parent', 'priority', 'epic by Vikha'],
    ],
  );
});

test('AC2: a task called anew with one under it names by Vikha its key and, of the two, only what it holds or waits for', () => {
  const asked = { project: 'pier', parent: null };
  const told = (from: string, to: string, kind?: string): string[] => {
    const link = makeKeptLink({ from, to, ...(kind === undefined ? {} : { kind }) });
    const held = { ...makeHeldTasks(), links: [link] };
    const written = changedTask(held, { ...makeTaskChanging({}, asked), key: 'ACME-2' }, makeTaskSaver());
    return fieldsSaved({ held, written, asked }, 'PIER-1')
      .filter(({ isByVikha }) => isByVikha)
      .map(({ field }) => field);
  };
  assert.deepEqual(
    [told('ACME-3', 'ACME-2'), told('ACME-2', 'ACME-3'), told('ACME-2', 'ACME-3', 'relates'), told('ACME-9', 'ACME-2')],
    [
      ['epic', 'key', 'blocks'],
      ['epic', 'key', 'blockedBy'],
      ['epic', 'key'],
      ['epic', 'key'],
    ],
  );
});
