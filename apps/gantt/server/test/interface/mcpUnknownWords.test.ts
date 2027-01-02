// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What an agent says and a tool does not know is refused by its name, on every level of what is sent: passed over, the
 * agent would tell its person of a change that was not made, or of all the tasks as of those it asked for.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { ranked, rankedTasks, SETTING } from '../ranking.ts';
import { tasking } from '../tasking.ts';
import { callerOf, WHY } from '../workingAgent.ts';

/** What «Harbor» is given. */
const CHOSEN = { project: 'Harbor', priorities: ['high'], ...WHY };

/** What tools are called with, each with one word it does not know, and what it answers. */
const SAID: readonly (readonly [tool: string, words: string, sent: Readonly<Record<string, unknown>>])[] = [
  ['add_priority', 'Unrecognized key: "place"', { name: 'Later', color: 'blue', place: 1, ...WHY }],
  ['change_priority', 'Unrecognized key: "colour"', { priority: 'high', colour: 'blue', ...WHY }],
  ['order_priorities', 'Unrecognized key: "first"', { order: ['low'], first: 'low', ...WHY }],
  ['remove_priority', 'Unrecognized key: "project"', { priority: 'high', to: 'low', project: 'Harbor', ...WHY }],
  [
    'remove_priority',
    'each.0: Unrecognized key: "status"',
    { priority: 'high', each: [{ task: 'HARB-1', to: 'low', status: 'done' }], mark: 'm', ...WHY },
  ],
  ['choose_priorities', 'Unrecognized key: "default"', { ...CHOSEN, default: 'high' }],
  [
    'choose_priorities',
    'notes.0: Unrecognized key: "color"',
    { ...CHOSEN, notes: [{ priority: 'high', note: 'Now', color: 'red' }] },
  ],
  [
    'choose_priorities',
    'moves.0: Unrecognized key: "only"',
    { ...CHOSEN, moves: [{ from: 'low', to: 'high', only: ['HARB-1'] }] },
  ],
  ['read_tasks_having', 'Unrecognized key: "assignee"', { list: 'priorities', entry: 'high', assignee: 'dev-1' }],
  ['add_status', 'Unrecognized key: "types"', { name: 'Testing', means: 'review', types: ['bug'], ...WHY }],
  ['change_status', 'Unrecognized key: "color"', { status: 'review', name: 'Checking', color: 'red', ...WHY }],
  ['remove_status', 'Unrecognized key: "types"', { status: 'review', to: 'done', types: ['bug'], ...WHY }],
  ['add_type', 'Unrecognized key: "first"', { name: 'Idea', level: 'task', statuses: null, first: 'todo', ...WHY }],
  ['change_type', 'Unrecognized key: "level"', { type: 'bug', name: 'Defect', level: 'sub', ...WHY }],
  ['remove_type', 'Unrecognized key: "status"', { type: 'bug', to: 'task', status: 'done', ...WHY }],
  [
    'switch_check',
    'Unrecognized key: "until"',
    { rule: 'overdue', project: null, to: 'off', until: '2027-01-15', ...WHY },
  ],
  ['dismiss_problem', 'Unrecognized key: "until"', { problem: 'overdue:HARB-1', until: '2027-01-15', ...WHY }],
  ['mark_task', 'Unrecognized key: "project"', { task: 'HARB-1', mark: 'shared', project: 'Harbor', ...WHY }],
  ['read_plan', 'Unrecognized key: "priority"', { priority: 'high' }],
  ['read_people', 'Unrecognized key: "role"', { role: 'manager' }],
  ['read_costs', 'Unrecognized key: "category"', { category: 'tools' }],
  ['read_task', 'Unrecognized key: "since"', { task: 'HARB-1', parts: ['comments'], since: '2026-12-01' }],
  ['find_tasks', 'Unrecognized key: "priority"', { words: 'checkout', priority: ['high'] }],
  [
    'create_task',
    'Unrecognized key: "parts"',
    { title: 'Cart', project: 'Harbor', answer: 'short', parts: ['history'], ...WHY },
  ],
  ['change_task', 'Unrecognized key: "parts"', { task: 'HARB-1', due: null, answer: 'short', parts: [], ...WHY }],
  ['comment_task', 'Unrecognized key: "comment"', { task: 'HARB-1', text: 'Ready?', answer: 'short', ...WHY }],
  ['refresh_plan', 'Unrecognized key: "project"', { project: 'Harbor' }],
  ['match_tracker_person', 'Unrecognized key: "name"', { person: null, name: 'Dana' }],
];

test.each(SAID)('%s answers «%s», and nothing is kept', async (tool, words, sent) => {
  const dana = await tasking(SETTING);
  await rankedTasks(dana, 'high');
  const before = await ranked(dana);
  const answer = await callerOf(dana)(tool, sent);
  assert.deepEqual(answer, [true, `Input validation error: Invalid arguments for tool ${tool}: ${words}`]);
  assert.deepEqual(await ranked(dana), before);
});
