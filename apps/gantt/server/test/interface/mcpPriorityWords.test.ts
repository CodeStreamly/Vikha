// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What an agent is told of the tools of the priorities, and of each thing they take. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { ANSWERS, told } from '../toolWords.ts';

/** What a client is told of what a priority says. */
const SAID = {
  color: 'The colour it is drawn in',
  note: 'When to choose it, in a sentence people and agents choose by; null: nothing is said',
  first: 'true: a new task gets it from now on',
};

/** What a client is told of the priority a change is of. */
const PRIORITY = 'The priority, by its id or its name';

test('#808 AC6: a client is told what a priority added needs, and what a change of one may leave out', async () => {
  assert.deepEqual(
    [await told('add_priority'), await told('change_priority')],
    [
      [
        'Adds a priority of the workspace’s own at the end of the list. A project that chose its own does not work with it until it is given it.',
        { name: 'What the priority is called', ...SAID },
        ['name', 'color'],
      ],
      [
        'Changes what is named of a priority and leaves the rest as it is; its tasks keep it, under its new name.',
        { priority: PRIORITY, name: 'The new name; left out: stays as it is', ...SAID },
        ['priority'],
      ],
    ],
  );
});

test('#808 AC6: a client is told that the place in the list is what counts, and to ask where the tasks go', async () => {
  assert.deepEqual(
    [await told('order_priorities'), await told('remove_priority')],
    [
      [
        'Puts the workspace’s priorities in this order, the most important first. How important one is, is its place here, never its name.',
        { order: 'The priorities, by id or name; those left out come after, as they stood' },
        ['order'],
      ],
      [
        'Removes a priority for good, from every project that works with it too. When tasks have it, say in «to» which one they get; without that it is refused with how many there are: ask the person, never choose for them. read_tasks_having shows which they are.',
        { priority: PRIORITY, to: 'The priority its tasks get, by its id or its name', ...ANSWERS },
        ['priority'],
      ],
    ],
  );
});

test('#808 AC6: a client is told how a project is given the priorities it works with', async () => {
  assert.deepEqual(await told('choose_priorities'), [
    'Says which of the workspace’s priorities a project kept in Vikha works with, which one its new tasks get and when to choose each there. When its tasks have one that is left out, say in «moves» which they get; without that it is refused with how many there are: ask the person, never choose for them. read_tasks_having shows which they are: a mark given here is of a reading of this project.',
    {
      project: 'The project, by its id, its name, its code or a former name',
      priorities: 'The priorities it works with, by id or name, all of them; null: every one of the workspace’s',
      first:
        'The one its new tasks get; left out: the one they got, or the workspace’s, and when neither is among those named, the most important of these: ask the person then',
      notes: 'When to choose some of them in this project, in place of the workspace’s words; note null: as there',
      moves: 'Which priority the tasks of each one left out get',
    },
    ['project', 'priorities'],
  ]);
});
