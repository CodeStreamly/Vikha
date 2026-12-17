// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The task a Jira item is: its project, the people it names (authors of its changes, then its assignee; never an app
 * account) and its worklogs.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { taskOf } from '../../src/infrastructure/atlassian/tasks.ts';
import { makeFields } from '../factories.ts';

test('an item without a history names only its assignee, and without fields no one', () => {
  const assigned = taskOf({ key: 'AC-1', fields: makeFields({ assignee: { accountId: 'acc-1' } }) });
  const bare = taskOf({ key: 'AC-2' });
  assert.deepEqual(
    [assigned.people, assigned.project, bare.people, bare.logged],
    [[{ id: 'acc-1', name: 'acc-1' }], null, [], []],
  );
});

test('a change without an author names no one, and an app account is no person', () => {
  const task = taskOf({
    key: 'AC-3',
    fields: makeFields({ assignee: { accountId: 'bot-1', displayName: 'Automation', accountType: 'app' } }),
    changelog: {
      histories: [{ created: '2026-12-01T10:00:00.000+0200' }, { author: { accountId: 'acc-2', displayName: 'Kim' } }],
    },
  });
  assert.deepEqual(task.people, [{ id: 'acc-2', name: 'Kim' }]);
});

test('a worklog without its time counts zero seconds, and one without its author or day names neither', () => {
  const task = taskOf({
    key: 'AC-4',
    worklogs: [{}, { author: { accountId: 'acc-1' }, started: '2026-12-02T09:00:00.000+0200', timeSpentSeconds: 1800 }],
  });
  assert.deepEqual(task.logged, [
    { person: null, date: null, seconds: 0 },
    { person: 'acc-1', date: '2026-12-02', seconds: 1800 },
  ]);
});
