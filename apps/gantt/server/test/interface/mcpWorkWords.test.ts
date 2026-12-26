// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What an agent is told of the tools of the statuses and types, and of each thing they take (#241). */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { app, result } from '../agent.ts';

/** What a tool takes: each field with its words, and those it cannot do without. */
const TAKEN = z.object({
  properties: z.record(z.string(), z.object({ description: z.string().optional() })).optional(),
  required: z.array(z.string()).optional(),
});

/** A tool as a client lists it. */
const TOOL = z.object({ name: z.string(), description: z.string(), inputSchema: TAKEN });

/** The tool as a client lists it: its words, the words of its own fields, and the fields it cannot do without. */
async function told(name: string): Promise<unknown> {
  const { tools } = z.object({ tools: z.array(TOOL) }).parse(await result(await app(), 'tools/list'));
  return tools
    .filter((tool) => tool.name === name)
    .map(({ description, inputSchema: { properties = {}, required = [] } }) => [
      description,
      Object.fromEntries(
        Object.entries(properties)
          .filter(([field]) => !['by', 'comment', 'workspace'].includes(field))
          .map(([field, value]) => [field, value.description]),
      ),
      required.filter((field) => !['by', 'comment'].includes(field)),
    ])[0];
}

/** What a client is told a status may mean. */
const MEANS =
  'What the board, the load, the dates and the reports count it as. backlog: not planned yet; todo: to be started; progress: being done; review: being checked; waiting: under way, held by an answer; blocked: cannot go on; done: finished; canceled: will not be done';

/** What a client is told of the statuses of a type. */
const THROUGH =
  'The statuses its tasks go through, by id or name, one to start in and one that means done among them; null: every status';

/** What a client is told of a name an edit may leave out. */
const RENAMED = 'The new name; left out: stays as it is';

test('the lists are told of with what a name of null is and which tasks are counted', async () => {
  assert.deepEqual(await told('read_statuses_and_types'), [
    'The statuses the workspace’s tasks stand in, with what each means, and their types, with the level of each and the statuses it goes through (null: every one). One with name null is one every workspace starts with, never renamed: each reader sees it in their own language, and its id is its word. tasks says how many of the tasks the person you act for sees have it; a task read from a tracker keeps the tracker’s own status and counts in the one here that means the same, else in the nearest.',
    {},
    [],
  ]);
});

test('AC1 AC2: a client is told what a status and a type added need', async () => {
  assert.deepEqual(
    [await told('add_status'), await told('add_type')],
    [
      [
        'Adds a status of the workspace’s own, called as the team calls it. Every type that takes every status takes it too.',
        { name: 'What the status is called', means: MEANS },
        ['name', 'means'],
      ],
      [
        'Adds a type of task of the workspace’s own, called as the team calls it.',
        {
          name: 'What the type is called',
          level: 'over: a milestone over tasks; task: a task; sub: a sub-task. Given once: it never changes',
          statuses: THROUGH,
        },
        ['name', 'level', 'statuses'],
      ],
    ],
  );
});

test('AC3: a client is told what a change may leave out, and that a type’s level never changes', async () => {
  assert.deepEqual(
    [await told('change_status'), await told('change_type')],
    [
      [
        'Renames a status on every task that has it, or changes what it is counted as.',
        { status: 'The status, by its id or its name', name: RENAMED, means: MEANS },
        ['status'],
      ],
      [
        'Renames a type on every task that is of it, or changes the statuses its tasks go through. Its level cannot be changed: add another type instead.',
        { type: 'The type, by its id or its name', name: RENAMED, statuses: THROUGH },
        ['type'],
      ],
    ],
  );
});

test('AC4: a client is told to ask its person where the tasks of what it removes go', async () => {
  assert.deepEqual(
    [await told('remove_status'), await told('remove_type')],
    [
      [
        'Removes a status for good. When tasks have it, say in «to» where they go; without that it is refused with how many there are: ask the person, never choose for them. A task read from a tracker keeps the tracker’s own status and counts in the nearest one left, whatever «to» says.',
        { status: 'The status, by its id or its name', to: 'The status its tasks go to, by its id or its name' },
        ['status'],
      ],
      [
        'Removes a type for good. When tasks are of it, say in «to» which type of its level they become; without that it is refused with how many there are: ask the person, never choose for them. A task read from a tracker keeps the tracker’s own type and counts in the nearest one left, whatever «to» says.',
        { type: 'The type, by its id or its name', to: 'The type its tasks become, by its id or its name' },
        ['type'],
      ],
    ],
  );
});
