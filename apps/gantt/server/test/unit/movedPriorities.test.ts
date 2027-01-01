// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks that take another priority with a change of the lists, each with a line that keeps the names of that day, and
 * the ones nobody chose a priority for where a new task gets another from now on.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { firstsBefore, rankedAnew } from '../../src/domain/movedPriorities.ts';
import { makeChangeMade, makeOwnTask } from '../ownTasks.ts';
import { makeChoice, makeKept, makePriority, makeTasksOf } from '../priorities.ts';

test('#808 AC4: each task that takes another keeps a line of what both were called that day, and the rest have none', () => {
  const tasks = makeTasksOf('critical', 'normal', 'high');
  const gets = new Map([
    ['ACME-1', 'high'],
    ['ACME-3', 'high'],
  ]);
  const lists = { before: makeKept(), after: makeKept({ priorities: makeKept().priorities.slice(0, 3) }) };
  const moved = rankedAnew(tasks, { ...lists, gets: ({ key }) => gets.get(key) ?? null }, makeChangeMade());
  assert.deepEqual(moved, {
    tasks: makeTasksOf('high'),
    lines: [{ key: 'ACME-1', change: { field: 'priority', from: 'Critical', to: 'high', ...makeChangeMade() } }],
  });
});

test('#808 AC4: a place where a new task gets another one is told with the one it got before', () => {
  const tasks = ['harbor', 'pier', 'quay'].map((project, at) => makeOwnTask(`ACME-${String(at)}`, { project }));
  const before = makeKept({ choices: new Map([['pier', makeChoice()]]) });
  const after = { ...before, priority: 'critical', choices: new Map([...before.choices, ['quay', makeChoice()]]) };
  assert.deepEqual(firstsBefore(tasks, before, after), [
    ['harbor', 'normal'],
    ['quay', 'normal'],
  ]);
});

test('#808 AC4: a task of no project is told of no place, where the workspace’s own first is another one now', () => {
  const ofNone = makeOwnTask('ACME-9', { project: null });
  const after = makeKept({ priority: 'critical' });
  assert.deepEqual(firstsBefore([ofNone, ...makeTasksOf('low')], makeKept(), after), [['harbor', 'normal']]);
});

test('#808 AC4: one that is gone is told of no place: every task that had it was given another', () => {
  const after = makeKept({ priorities: [makePriority()], priority: 'critical' });
  const ofNone = makeOwnTask('ACME-9', { project: null });
  assert.deepEqual(firstsBefore([...makeTasksOf('normal'), ofNone], makeKept(), after), []);
});
