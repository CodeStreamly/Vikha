// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One Jira item as the chart draws it: hours only for a sub-task, «Blocks» links sorted, date changes by field id or
 * name, Blocked from its last blocking change, and the marks (LOE, invoice, what blocks it) only where they belong.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { itemOf } from '../../src/infrastructure/atlassian/issues.ts';
import type { RawHistory, RawItem } from '../../src/infrastructure/atlassian/raw.ts';
import { makeFields } from '../factories.ts';

/** A change of status on this day by Kim. */
function moved(created: string, to: string): RawHistory {
  return {
    created: `${created}T09:00:00.000+0200`,
    author: { accountId: 'acc-kim' },
    items: [{ field: 'status', toString: to }],
  };
}

/** Its history out of date order: blocked on 5 Mar, dates and priority set on 1 Mar, in progress on 3 Mar, priority on 6 Mar. */
function makeBlockedHistory(): RawHistory[] {
  return [
    moved('2026-03-05', 'Blocked'),
    {
      created: '2026-03-01T09:00:00.000+0200',
      author: { accountId: 'acc-kim' },
      items: [
        { field: 'status', toString: 'Blocked' },
        { fieldId: 'duedate', field: 'Due date', from: '2026-03-10', to: '2026-03-20', toString: null },
        { field: 'Start date', from: null, to: '2026-03-02', toString: null },
        { fieldId: 'priority', field: 'Priority', from: 'Low', to: 'High', toString: 'High' },
      ],
    },
    moved('2026-03-03', 'In Progress'),
    { created: '2026-03-06T09:00:00.000+0200', items: [{ field: 'priority', toString: 'High' }] },
  ];
}

/** A sub-task that is Blocked, with hours, links, labels, comments and a history given out of order. */
function makeBlockedSubtask(): RawItem {
  return {
    key: 'AC-2',
    fields: {
      summary: 'Wire the form',
      issuetype: { name: 'Sub-task' },
      status: { name: 'Blocked', statusCategory: { key: 'indeterminate' } },
      assignee: { accountId: 'acc-kim' },
      parent: { key: 'AC-1' },
      customfield_10015: '2026-03-02',
      duedate: '2026-03-20',
      created: '2026-02-27T08:00:00.000+0200',
      resolutiondate: '2026-03-21T08:00:00.000+0200',
      timeoriginalestimate: 5400,
      timespent: 3600,
      labels: ['b', 'invoice', 'a'],
      issuelinks: [
        { type: { name: 'Blocks' }, outwardIssue: { key: 'AC-9' } },
        { type: { name: 'Blocks' }, outwardIssue: { key: 'AC-5' } },
        { type: { name: 'Relates' }, outwardIssue: { key: 'AC-7' } },
        { type: { name: 'Blocks' }, inwardIssue: { key: 'AC-8' } },
      ],
      comment: { comments: [{ body: 'first' }, { body: 'waiting for the client' }] },
    },
    changelog: { histories: makeBlockedHistory() },
  };
}

/** That sub-task as the chart reads it. */
const BLOCKED = itemOf(makeBlockedSubtask());

test('a blocked sub-task: its hours, sorted links and labels, date changes and the day it was blocked', () => {
  assert.deepEqual(BLOCKED, {
    key: 'AC-2',
    type: 'subtask',
    title: 'Wire the form',
    project: null,
    parent: 'AC-1',
    epic: null,
    start: '2026-03-02',
    due: '2026-03-20',
    status: 'Blocked',
    cat: 'progress',
    assignee: 'acc-kim',
    estimate: 1.5,
    spent: 1,
    blocks: ['AC-5', 'AC-9'],
    created: '2026-02-27',
    closed: null,
    history: [
      { field: 'due', from: '2026-03-10', to: '2026-03-20', by: 'acc-kim', at: '2026-03-01' },
      { field: 'start', from: null, to: '2026-03-02', by: 'acc-kim', at: '2026-03-01' },
    ],
    labels: ['a', 'b', 'invoice'],
    invoice: true,
    blockedSince: '2026-03-05',
    blockedNote: 'waiting for the client',
  });
});

test('a Blocked item whose last change of status unblocked it has no day blocked', () => {
  const item = itemOf({
    key: 'AC-3',
    fields: { issuetype: { name: 'Task' }, status: { name: 'Blocked', statusCategory: { key: 'indeterminate' } } },
    changelog: { histories: [moved('2026-03-02', 'In Progress'), moved('2026-03-01', 'Blocked')] },
  });
  assert.equal(item.blockedSince, undefined);
  assert.equal(item.blockedNote, undefined);
  assert.equal(item.invoice, undefined);
});

test('a task in progress has no hours, no closing day and none of the marks', () => {
  const item = itemOf({
    key: 'AC-4',
    fields: makeFields({
      summary: 'Support — LOE',
      issuetype: { name: 'Task' },
      resolutiondate: '2026-03-21T08:00:00.000+0200',
      timeoriginalestimate: 3600,
      timespent: 3600,
      comment: { comments: [{ body: 'on it' }] },
    }),
  });
  assert.deepEqual(
    [item.estimate, item.spent, item.closed, item.loe, item.blockedNote],
    [null, null, null, undefined, undefined],
  );
});
