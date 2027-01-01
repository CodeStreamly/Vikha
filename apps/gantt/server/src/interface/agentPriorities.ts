// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's tools of the priorities of tasks: one of the workspace's added, changed, put elsewhere in the order or
 * removed, and a project given the ones it works with, by the rules and rights of the page.
 *
 * @remarks
 * The priorities are read with the statuses and types (`agentWork.ts`). A priority is named by its id or its name. A
 * change that would leave tasks with nobody's answer is refused with how many there are, so the person is asked.
 */
import { PRIORITY_COLORS } from '@vikha/domain';
import { z } from 'zod';
import { changeSaidPriorities, givePriorities } from '../application/priorities.ts';
import type { PrioritiesHeld } from '../domain/changingPriorities.ts';
import type { GivenTo, Giving } from '../domain/givingPriorities.ts';
import { givingSaid } from '../domain/givingSaid.ts';
import { PRIORITIES_GIVEN } from '../domain/needs.ts';
import type { PrioritySaid } from '../domain/prioritySaid.ts';
import { changerSaid, listChanging } from './agentLists.ts';
import type { Registering } from './agentPlaces.ts';
import { AUTHOR, projectSaid } from './agentRecords.ts';
import { ADDS, tool } from './agentToolSpec.ts';
import { ANSWERS, CHANGES, NAMED, REMOVES } from './agentWork.ts';
import { MAX_PRIORITIES, WORDS } from './priorityBodies.ts';

/** What a priority is called. */
const CALLED = WORDS.unwrap();

/** The colour of a priority. */
const COLOR = z.enum(PRIORITY_COLORS).describe('The colour it is drawn in');

/** When to choose it. */
const NOTE = WORDS.describe('When to choose it, in a sentence people and agents choose by; null: nothing is said');

/** That a new task gets it. */
const FIRST = z.literal(true).optional().describe('true: a new task gets it from now on');

/** The priority a change is of. */
const PRIORITY = NAMED.describe('The priority, by its id or its name');

/** The tool that makes this change of the workspace's priorities of what it takes. */
const changing = listChanging<PrioritySaid>(changeSaidPriorities);

/** A project as an agent names it. */
export const PROJECT = z.string().min(1).max(200);

/** What a project is given. */
const GIVEN = z.object({
  project: PROJECT.describe('The project, by its id, its name, its code or a former name'),
  priorities: z
    .array(NAMED)
    .max(MAX_PRIORITIES)
    .nullable()
    .describe('The priorities it works with, by id or name, all of them; null: every one of the workspace’s'),
  first: NAMED.optional().describe(
    'The one its new tasks get; left out: the one they got, or the workspace’s, and when neither is among those named, the most important of these: ask the person then',
  ),
  notes: z
    .array(z.strictObject({ priority: NAMED, note: WORDS }))
    .max(MAX_PRIORITIES)
    .optional()
    .describe('When to choose some of them in this project, in place of the workspace’s words; note null: as there'),
  moves: z
    .array(z.strictObject({ from: NAMED, to: NAMED, ...ANSWERS }))
    .max(MAX_PRIORITIES)
    .optional()
    .describe('Which priority the tasks of each one left out get'),
  ...AUTHOR,
});

/** What each change of the workspace's list takes. */
const SENT = {
  added: z.object({
    name: CALLED.describe('What the priority is called'),
    ...{ color: COLOR, note: NOTE.default(null), first: FIRST },
  }),
  changed: z.object({
    priority: PRIORITY,
    name: CALLED.optional().describe('The new name; left out: stays as it is'),
    ...{ color: COLOR.optional(), note: NOTE.optional(), first: FIRST },
  }),
  removed: z.object({
    priority: PRIORITY,
    to: NAMED.optional().describe('The priority its tasks get, by its id or its name'),
    ...ANSWERS,
  }),
};

/** The tools of the workspace's priorities, and of those a project works with. */
export const PRIORITIES: readonly Registering[] = [
  changing(
    {
      name: 'add_priority',
      title: 'Add a priority for tasks',
      description:
        'Adds a priority of the workspace’s own at the end of the list. A project that chose its own does not work with it until it is given it.',
      hints: ADDS,
    },
    SENT.added,
    (sent) => ({ action: 'priority.add', ...sent }),
  ),
  changing(
    {
      name: 'change_priority',
      title: 'Rename a priority or say when to choose it',
      description:
        'Changes what is named of a priority and leaves the rest as it is; its tasks keep it, under its new name.',
      hints: CHANGES,
    },
    SENT.changed,
    (sent) => ({ action: 'priority.edit', ...sent }),
  ),
  changing(
    {
      name: 'order_priorities',
      title: 'Put the priorities in order',
      description:
        'Puts the workspace’s priorities in this order, the most important first. How important one is, is its place here, never its name.',
      hints: CHANGES,
    },
    z.object({
      order: z
        .array(NAMED)
        .min(1)
        .max(MAX_PRIORITIES)
        .describe('The priorities, by id or name; those left out come after, as they stood'),
    }),
    (sent) => ({ action: 'priority.move', ...sent }),
  ),
  changing(
    {
      ...{ name: 'remove_priority', title: 'Remove a priority', hints: REMOVES },
      description:
        'Removes a priority for good, from every project that works with it too. When tasks have it, say in «to» which one they get; without that it is refused with how many there are: ask the person, never choose for them. read_tasks_having shows which they are.',
    },
    SENT.removed,
    (sent) => ({ action: 'priority.remove', ...sent }),
  ),
  tool({
    ...{ name: 'choose_priorities', title: 'Choose the priorities a project works with' },
    ...{ hints: CHANGES, need: PRIORITIES_GIVEN, input: GIVEN },
    description:
      'Says which of the workspace’s priorities a project kept in Vikha works with, which one its new tasks get and when to choose each there. When its tasks have one that is left out, say in «moves» which they get; without that it is refused with how many there are: ask the person, never choose for them. read_tasks_having shows which they are: a mark given here is of a reading of this project.',
    run: async (services, { by, comment, project: called, ...said }, caller) => {
      const changer = await changerSaid(services, caller, { by, comment, action: 'priority.give' });
      const project = await projectSaid(services, called, caller);
      const asked = (held: PrioritiesHeld, to: GivenTo): Giving => givingSaid(held, to, said);
      return { project: await givePriorities(services, { project, asked }, changer) };
    },
  }),
];
