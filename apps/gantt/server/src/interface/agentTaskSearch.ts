// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's tool that finds tasks, by words and by what they are, a short line each.
 *
 * @remarks
 * It answers by pages, asked for by how many lines to pass over, so an agent reads no more than it needs; the plan
 * whole is `read_plan`'s, a task whole `read_task`'s. What the words and the filters mean is the domain's
 * (`tasksFound.ts`); what a line says is `agentTaskAnswers.ts`'s.
 */
import { z } from 'zod';
import { findTasks } from '../application/findingTasks.ts';
import { readerOf } from './agentAnswers.ts';
import type { Registering } from './agentPlaces.ts';
import { CHOSEN, PROJECTS_CHOSEN } from './agentPlan.ts';
import { foundTold } from './agentTaskAnswers.ts';
import { READS, tool } from './agentToolSpec.ts';

/** A filter any of whose values will do, told by what of the tasks it keeps. */
const only = (kept: string): z.ZodOptional<typeof CHOSEN> => CHOSEN.optional().describe(`Only tasks ${kept}`);

/** How many tasks are answered with. */
const LIMIT = z.int().min(1).max(50).default(20).describe('How many tasks to answer with, fifty at most');

/** What tasks may be asked for, and which page of them. */
const FIND = z.strictObject({
  words: z.string().trim().min(1).max(200).optional().describe('Words that must all be in the task, or its key'),
  projects: PROJECTS_CHOSEN,
  statuses: only('in these statuses, each by its id or its name (read_statuses_and_types)'),
  types: only('of these types, each by its id or its name (read_statuses_and_types)'),
  priorities: only('of these priorities, each by its id or its name (read_statuses_and_types)'),
  labels: only('with any of these labels'),
  epics: only('under these milestones, each by its key or its title'),
  people: only('these people do, each by the id or the name (read_people)'),
  waitsOnNothing: z
    .boolean()
    .optional()
    .describe('true: only those not finished that wait on no task and in no status that means waiting or blocked'),
  limit: LIMIT,
  skip: z.int().min(0).default(0).describe('How many of those found to pass over, as next says'),
});

/** The search. */
export const SEARCH: Registering = tool({
  ...{ name: 'find_tasks', title: 'Find tasks', hints: READS, input: FIND },
  description:
    'Finds tasks by words, by what they are, or by both, a tracker’s too as far as Vikha reads them, and answers with ' +
    'a short line for each; read_task gives one whole. Every word must be in the task, in any case and as a part of a ' +
    'longer word too: in its title, labels, criteria, description or comments; a key finds its task. Those closest to ' +
    'the words come first, then the higher priority by the order of the workspace’s own, then the older. Any value of ' +
    'one filter will do, all the filters given must hold, and with none every task is found. total says how many there are; next, when there are more, ' +
    'what to ask beside the same for the next ones; once you changed any of them, ask from skip 0 again, or one is passed over. A line says the status and the type as the workspace calls them and ' +
    'leaves out what the task does not have; waitsOn names the tasks not finished that hold it up. unknown says what ' +
    'was named and is not known, nothing why no task is found.',
  run: async (services, ask, caller) => foundTold(await findTasks(services, ask, readerOf(caller))),
});
