// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's tools of the workspace's task statuses and types: the lists read, and one status or type added, changed
 * or removed, by the rules and rights the page's settings go by.
 *
 * @remarks
 * An agent names an entry by its id or its name and sends only what is to change; what it names is looked up in the
 * lists as they are held then (`domain/workSaid.ts`). A client asks its person before a change by the tool's hint, and a
 * removal that leaves tasks with nowhere to go is refused with how many there are, so the person is asked that too.
 */
import { WORK_LEVELS, WORK_MEANINGS } from '@vikha/domain';
import { z } from 'zod';
import { authorOf, personOf } from '../application/author.ts';
import { heldClock } from '../application/copyParts.ts';
import { changeSaidWork, readWork } from '../application/work.ts';
import { reasonProblem, RefusedError } from '../domain/recording.ts';
import type { WorkSaid } from '../domain/workSaid.ts';
import type { Caller, Hints, Need } from './agentAnswers.ts';
import type { Registering } from './agentPlaces.ts';
import { askerOf } from './agentReach.ts';
import { AUTHOR, byAgent } from './agentRecords.ts';
import { ADDS, CHART, reading, tool } from './agentToolSpec.ts';
import type { Services } from './services.ts';
import { CALLED, MAX_ID, MAX_STATUSES } from './workBodies.ts';

/** What the history of a task changed by an agent calls it. */
export const AGENT = 'Agent';

/** What changing the lists needs, as the page's settings do. */
const SETTINGS: Need = { area: 'settings', level: 'edit' };

/** The hints of a tool that changes what was there: a repeat changes nothing more. */
export const CHANGES = { ...ADDS, destructiveHint: true, idempotentHint: true };

/** The hints of a tool that removes what was there. */
const REMOVES = { ...ADDS, destructiveHint: true };

/** An entry named by its id or its name. */
export const NAMED = z.string().trim().normalize('NFC').min(1).max(MAX_ID);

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
  z.object({ status: STATUS, to: TO.describe('The status its tasks go to, by its id or its name') }),
  z.object({ type: TYPE, to: TO.describe('The type its tasks become, by its id or its name') }),
];

/** For whom an agent makes a change, and why. */
const WHY = z.object(AUTHOR);

/** A change as an agent asks for it: for whom, why and what. */
type Asked = z.infer<typeof WHY> & { readonly said: WorkSaid };

/**
 * The person a change is made in the name of: the one the agent acts for, known by their email, as a change of theirs on
 * the page is; for the workspace's key the person of the plan the agent names.
 *
 * @throws RefusedError when the agent holds the key and names nobody of the plan.
 */
async function signerOf(services: Services, { person }: Caller, { by: named, comment, said }: Asked): Promise<string> {
  if (person !== null) return person.email;
  const by = await authorOf(services.workspace, null, named);
  const people = new Set((await services.plan.last()).plan.people.map(({ id }) => id));
  const problem = reasonProblem({ action: said.action, by, comment }, people);
  if (problem !== null) throw new RefusedError(problem);
  return by;
}

/** Make the change in the name of its person; the lists after it. */
async function changed(services: Services, caller: Caller, asked: Asked): Promise<unknown> {
  const by = await signerOf(services, caller, asked);
  const { workspace } = services;
  const mover = caller.person === null ? by : await personOf(workspace, caller.person.email);
  const moving = { by: mover, at: heldClock(workspace).minute(), agent: AGENT };
  const why = { by, comment: asked.comment, lead: byAgent(caller), projects: caller.access.projects, moving };
  return changeSaidWork(services, asked.said, why);
}

/** What a tool is called, by an agent and by a person, and what it says it does. */
type Words = Readonly<Record<'name' | 'title' | 'description', string>>;

/** The tool that makes this change of what it takes, under the right the page's settings need. */
function changing<Input extends z.ZodObject>(
  words: Words & { readonly hints: Hints },
  input: Input,
  said: (sent: z.infer<Input>) => WorkSaid,
): Registering {
  const signed: z.ZodObject = input.extend(AUTHOR);
  return tool({
    ...{ ...words, need: SETTINGS, input: signed },
    run: (services, sent, caller) => changed(services, caller, { ...WHY.parse(sent), said: said(input.parse(sent)) }),
  });
}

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
function removal(list: 'statuses' | 'types', entry: string, to: string | undefined): WorkSaid {
  return { action: 'work.remove', list, entry, to };
}

/** The tools that remove a status or a type. */
const REMOVALS: readonly Registering[] = [
  changing(
    {
      name: 'remove_status',
      title: 'Remove a status',
      description:
        'Removes a status for good. When tasks have it, say in «to» where they go; without that it is refused with how many there are: ask the person, never choose for them. A task read from a tracker keeps the tracker’s own status and counts in the nearest one left, whatever «to» says.',
      hints: REMOVES,
    },
    STATUS_REMOVAL,
    ({ status: entry, to }) => removal('statuses', entry, to),
  ),
  changing(
    {
      name: 'remove_type',
      title: 'Remove a type of task',
      description:
        'Removes a type for good. When tasks are of it, say in «to» which type of its level they become; without that it is refused with how many there are: ask the person, never choose for them. A task read from a tracker keeps the tracker’s own type and counts in the nearest one left, whatever «to» says.',
      hints: REMOVES,
    },
    TYPE_REMOVAL,
    ({ type: entry, to }) => removal('types', entry, to),
  ),
];

/** The tools of the workspace's statuses and types. */
export const WORK: readonly Registering[] = [
  reading(
    {
      name: 'read_statuses_and_types',
      title: 'Read the statuses and types of tasks',
      description:
        'The statuses the workspace’s tasks stand in, with what each means, and their types, with the level of each and the statuses it goes through (null: every one). One with name null is one every workspace starts with, never renamed: each reader sees it in their own language, and its id is its word. tasks says how many of the tasks the person you act for sees have it; a task read from a tracker keeps the tracker’s own status and counts in the one here that means the same, else in the nearest.',
      need: { ...CHART, orArea: 'tasks' },
    },
    (services, caller) => readWork(services, askerOf(caller)),
  ),
  ...ADDITIONS,
  ...EDITS,
  ...REMOVALS,
];
