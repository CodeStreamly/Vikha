// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The defaults of the tasks to find that the tests of the search build on (`test/finding.ts`). */
import assert from 'node:assert/strict';
import { USUAL_PRIORITIES, USUAL_WORK } from '@vikha/domain';
import { test } from 'vitest';
import { keysFound, makeFindable, makeSearched, makeTwoSites, makeUsual, makeWritten } from '../finding.ts';

test('a task to find is «Checkout» of the site, to be started, of the usual priority and nobody’s', () => {
  const { title, project, type, status, priority, assignee, labels, created } = makeFindable('HARB-1');
  assert.deepEqual(
    [title, project, type, status, priority, assignee, labels, created],
    ['Checkout', 'site', 'task', 'To Do', 'normal', null, null, '2026-11-01'],
  );
  assert.equal(makeFindable('HARB-1', { title: 'Cart' }).title, 'Cart');
});

test('a plan to search has Dana, Omar and the usual lists, and says which keys an ask finds in it', () => {
  const plan = makeSearched([makeFindable('HARB-1'), makeFindable('HARB-2', { title: 'Cart' })]);
  const lists = { ...USUAL_WORK, ...USUAL_PRIORITIES };
  assert.deepEqual([plan.people.map(({ name }) => name), plan.work], [['Dana Reed', 'Omar Lind'], lists]);
  assert.deepEqual([keysFound(plan, { words: 'cart' }), makeSearched([], { people: [] }).people], [['HARB-2'], []]);
});

test('a comment is pm-1’s, in the words given', () => {
  assert.deepEqual(makeWritten('Ready?'), { id: 'said-1', at: '2026-12-01T09:00', by: 'pm-1', text: 'Ready?' });
});

test('of two sites the site has two tasks, and the pier a milestone and a task that holds one of them up', () => {
  assert.deepEqual(
    makeTwoSites().items.map(({ key, project, blockedBy }) => [key, project, blockedBy]),
    [
      ['HARB-1', 'site', ['PIER-2', 'HARB-2']],
      ['HARB-2', 'site', undefined],
      ['PIER-1', 'pier', undefined],
      ['PIER-2', 'pier', undefined],
    ],
  );
});

test('the tasks of a team at work are as many as asked, each with its own key, every fifth one waiting', () => {
  const tasks = makeUsual(6);
  assert.deepEqual(tasks.map(({ key, blockedBy }) => [key, blockedBy]).slice(3), [
    ['HARB-103', undefined],
    ['HARB-104', ['HARB-103']],
    ['HARB-105', undefined],
  ]);
  assert.deepEqual([tasks.length, tasks[0]?.title.length, tasks[0]?.statusName], [6, 57, 'Design review']);
});
