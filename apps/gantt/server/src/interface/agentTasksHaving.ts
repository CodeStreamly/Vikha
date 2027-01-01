// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's reading of the tasks that have a status, a type or a priority, before it is removed or left out of a
 * project: what the page shows its person then, a page at a time, with a mark in place of all the keys.
 */
import { z } from 'zod';
import { readHaving } from '../application/work.ts';
import { HAVING_SEEN } from '../domain/needs.ts';
import type { Registering } from './agentPlaces.ts';
import { PROJECT } from './agentPriorities.ts';
import { askerOf } from './agentReach.ts';
import { filedIn } from './agentRecords.ts';
import { READS, tool } from './agentToolSpec.ts';
import { NAMED } from './agentWork.ts';

/** Which tasks are read. */
const ASKED = z.object({
  list: z.enum(['statuses', 'types', 'priorities']).describe('The list of the entry the tasks have'),
  entry: NAMED.describe('The status, the type or the priority, by its id or its name'),
  project: PROJECT.optional().describe(
    'The project, by its id, its name, its code or a former name; left out: every project',
  ),
  page: z.int().min(1).default(1).describe('The page, from 1, a hundred tasks each'),
});

/** The tool that reads which tasks have an entry of the lists. */
export const TASKS_HAVING: readonly Registering[] = [
  tool({
    ...{ name: 'read_tasks_having', title: 'Read which tasks have a status, a type or a priority' },
    ...{ hints: READS, need: HAVING_SEEN, input: ASKED },
    description:
      'The tasks kept in Vikha that have one status, type or priority, to show the person before it is removed or left out of a project: tasks says how many, shown a page of them. tracked says how many a tracker keeps count in it too: no removal moves them. mark stands for all of them, not for the page: a removal or a choice given it, with an answer of their own for some tasks, is made only while the same tasks have the entry. Read without a project for a removal, with it for the priorities a project works with.',
    run: async (services, { list, entry, project = null, page }, caller) =>
      readHaving(services, askerOf(caller), { list, entry, page, project: await filedIn(services, project, caller) }),
  }),
];
