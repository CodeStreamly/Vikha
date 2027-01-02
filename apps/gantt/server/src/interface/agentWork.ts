// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's tools of the workspace's task statuses and types: the lists read, the priorities with them, and one status
 * or type added, changed or removed, by the rules and rights the page's settings go by.
 *
 * @remarks
 * An agent names an entry by its id or its name and sends only what is to change; what it names is looked up in the
 * lists as they are held then (`domain/workSaid.ts`). A client asks its person before a change by the tool's hint, and a
 * removal that leaves tasks with nowhere to go is refused with how many there are, so the person is asked that too.
 */
import { LINK_KINDS, linkNote, linkSaid, WORK_LEVELS, WORK_MEANINGS } from '@vikha/domain';
import { z } from 'zod';
import { changeSaidWork, readWork } from '../application/work.ts';
import type { AnswersSaid } from '../domain/answersSaid.ts';
import type { WorkSaid } from '../domain/workSaid.ts';
import { readerOf } from './agentAnswers.ts';
import { listChanging } from './agentLists.ts';
import type { Registering } from './agentPlaces.ts';
import { ADDS, reading } from './agentToolSpec.ts';
import { MAX_ID } from './answerBodies.ts';
import { CALLED, MAX_STATUSES } from './workBodies.ts';

/** The hints of a tool that changes what was there: a repeat changes nothing more. */
export const CHANGES = { ...ADDS, destructiveHint: true, idempotentHint: true };

/** The hints of a tool that removes what was there. */
export const REMOVES = { ...ADDS, destructiveHint: true };

/** An entry named by its id or its name. */
export const NAMED = z.string().trim().normalize('NFC').min(1).max(MAX_ID);

/** The most tasks an agent says an answer of their own for in one call. */
const MAX_OWN = 1000;

/** The mark of a reading. */
const MARK = z
  .string()
  .max(MAX_ID)
  .optional()
  .describe(
    'The «mark» read_tasks_having answered, needed with «each»: when other tasks have it by then, nothing is changed',
  );

/** What one task gets. */
const OWN = z.strictObject({ task: z.string().min(1).max(MAX_ID), to: NAMED });

/** The tasks with an answer of their own when what they have goes, and the mark of the reading that showed them. */
export const ANSWERS = {
  each: z
    .array(OWN)
    .max(MAX_OWN)
    .optional()
    .describe(
      'The tasks that get another one than the rest, each by its key, with what it gets, by its id or its name',
    ),
  mark: MARK,
};

/** The same where a type goes, with the status a task gets in its new type. */
const ANSWERS_OF_TYPE = {
  each: z
    .array(OWN.extend({ status: NAMED.optional() }))
    .max(MAX_OWN)
    .optional()
    .describe(
      'The tasks that become of another type than the rest, each by its key, with the type and, only where that type has not the status the task is in, the status it gets; without it the nearest in meaning',
    ),
  mark: MARK,
};

/** What a status means. */
const MEANS = z
  .enum(WORK_MEANINGS)
  .describe(
    'What the board, the load, the dates and the reports count it as. backlog: not planned yet; todo: to be started; progress: being done; review: being checked; waiting: under way, held by an answer; blocked: cannot go on; done: finished; canceled: will not be done',
  );

/** The level of a type. */
const LEVEL = z
  .enum(WORK_LEVELS)
  .describe('over: a milestone over tasks; task: a task; sub: a sub-task. Given once: it never changes');

/** The statuses a type goes through. */
const THROUGH = z
  .array(NAMED)
  .max(MAX_STATUSES)
  .nullable()
  .describe(
    'The statuses its tasks go through, by id or name, one to start in and one that means done among them; null: every status',
  );

/** A name an edit may leave as it is. */
const NEW_NAME = CALLED.optional().describe('The new name; left out: stays as it is');

/** The status, and the type, an edit or a removal is of. */
const [STATUS, TYPE] = [
  NAMED.describe('The status, by its id or its name'),
  NAMED.describe('The type, by its id or its name'),
];

/** Where the tasks of what is removed go. */
const TO = NAMED.optional();

/** What changes a status, and what changes a type. */
const [STATUS_EDIT, TYPE_EDIT] = [
  z.object({ status: STATUS, name: NEW_NAME, means: MEANS.optional() }),
  z.object({ type: TYPE, name: NEW_NAME, statuses: THROUGH.optional() }),
];

/** What removes a status, and what removes a type. */
const [STATUS_REMOVAL, TYPE_REMOVAL] = [
  z.object({ status: STATUS, to: TO.describe('The status its tasks go to, by its id or its name'), ...ANSWERS }),
  z.object({ type: TYPE, to: TO.describe('The type its tasks become, by its id or its name'), ...ANSWERS_OF_TYPE }),
];

/** The tool that makes this change of the statuses or types of what it takes. */
const changing = listChanging<WorkSaid>(changeSaidWork);

/** The tools that add a status or a type. */
const ADDITIONS: readonly Registering[] = [
  changing(
    {
      name: 'add_status',
      title: 'Add a status for tasks',
      description:
        'Adds a status of the workspace’s own, called as the team calls it. Every type that takes every status takes it too.',
      hints: ADDS,
    },
    z.object({ name: CALLED.describe('What the status is called'), means: MEANS }),
    (sent) => ({ action: 'work.add', list: 'statuses', ...sent }),
  ),
  changing(
    {
      name: 'add_type',
      title: 'Add a type of task',
      description: 'Adds a type of task of the workspace’s own, called as the team calls it.',
      hints: ADDS,
    },
    z.object({ name: CALLED.describe('What the type is called'), level: LEVEL, statuses: THROUGH }),
    (sent) => ({ action: 'work.add', list: 'types', ...sent }),
  ),
];

/** The tools that change a status or a type. */
const EDITS: readonly Registering[] = [
  changing(
    {
      name: 'change_status',
      title: 'Rename a status or change what it means',
      description: 'Renames a status on every task that has it, or changes what it is counted as.',
      hints: CHANGES,
    },
    STATUS_EDIT,
    ({ status: entry, ...to }) => ({ action: 'work.edit', list: 'statuses', entry, ...to }),
  ),
  changing(
    {
      name: 'change_type',
      title: 'Rename a type or change its statuses',
      description:
        'Renames a type on every task that is of it, or changes the statuses its tasks go through. Its level cannot be changed: add another type instead.',
      hints: CHANGES,
    },
    TYPE_EDIT,
    ({ type: entry, ...to }) => ({ action: 'work.edit', list: 'types', entry, ...to }),
  ),
];

/** The removal of an entry, its tasks going where it says. */
function removal(
  list: 'statuses' | 'types',
  entry: string,
  going: AnswersSaid & { readonly to?: string | undefined },
): WorkSaid {
  return { action: 'work.remove', list, entry, ...going };
}

/** The tools that remove a status or a type. */
const REMOVALS: readonly Registering[] = [
  changing(
    {
      name: 'remove_status',
      title: 'Remove a status',
      description:
        'Removes a status for good. When tasks have it, say in «to» where they go; without that it is refused with how many there are: ask the person, never choose for them. The status in «to» takes its place in the types that went through it too. read_tasks_having shows which they are. A task read from a tracker keeps the tracker’s own status and counts in the nearest one left, whatever «to» says.',
      hints: REMOVES,
    },
    STATUS_REMOVAL,
    ({ status: entry, ...going }) => removal('statuses', entry, going),
  ),
  changing(
    {
      name: 'remove_type',
      title: 'Remove a type of task',
      description:
        'Removes a type for good. When tasks are of it, say in «to» which type of its level they become; without that it is refused with how many there are: ask the person, never choose for them. read_tasks_having shows which they are. A task read from a tracker keeps the tracker’s own type and counts in the nearest one left, whatever «to» says.',
      hints: REMOVES,
    },
    TYPE_REMOVAL,
    ({ type: entry, ...going }) => removal('types', entry, going),
  ),
];

/** The kinds a link may be of, as an agent is told them. */
const KINDS = LINK_KINDS.map((kind) => ({
  id: kind.id,
  from: linkSaid(kind, 'from'),
  to: linkSaid(kind, 'to'),
  note: linkNote(kind),
}));

/** The tools of the workspace's statuses and types. */
export const WORK: readonly Registering[] = [
  reading(
    {
      name: 'read_statuses_and_types',
      title: 'Read the statuses, types and priorities of tasks',
      description:
        'The statuses the workspace’s tasks stand in, with what each means, and their types, with the level of each and the statuses it goes through (null: every one). One with name null is one every workspace starts with, never renamed: each reader sees it in their own language, and its id is its word. tasks says how many of the tasks the person you act for sees have it; a task read from a tracker keeps the tracker’s own status and counts in the one here that means the same, else in the nearest. priorities are the workspace’s own, the most important first, with note for when to choose each, and priority the id a new task gets; projects lists each project that works with some of them only, with its own words for when to choose one: a project not listed works with all of them. links are the kinds of a link between two tasks, each with what the one it goes from is to the other, what the other is to it, and when to choose it.',
    },
    async (services, caller) => ({ ...(await readWork(services, readerOf(caller))), links: KINDS }),
  ),
  ...ADDITIONS,
  ...EDITS,
  ...REMOVALS,
];
