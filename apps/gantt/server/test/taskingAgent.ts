// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Dana's agent at the tasks kept in Vikha: for whom it saves one and why, what its tools answer, and «Harbor» with a few
 * tasks made by it.
 */
import assert from 'node:assert/strict';
import { z } from 'zod';
import type { DanasClient } from './grantPeople.ts';
import { TASK } from './tasking.ts';
import { callerOf, type Calling } from './workingAgent.ts';

/** For whom an agent saves a task, and why. */
export const AGREED = { by: 'pm-1', comment: 'agreed' };

/** What a call of this tool says of who saves, and why: a reading or a search saves nothing, and a comment has no reason beside it. */
export function makeSigned(tool: string): Readonly<Partial<typeof AGREED>> {
  if (tool.startsWith('read_') || tool === 'find_tasks') return {};
  return tool === 'comment_task' ? { by: AGREED.by } : AGREED;
}

/** What a client is told of the days of the work a task is changed with. */
export const makeDayWords = (): Readonly<Record<string, string>> => ({
  began: 'The day its work truly began, said of one that has begun; null: the day Vikha counts',
  closed: 'The day it was truly finished or cancelled, said of one that is; null: the day Vikha counts',
});

/** What a client is told of the fields a task is made or changed with, undefined where the name says it all. */
export const makeFieldWords = (): Readonly<Record<string, string | undefined>> => ({
  ...{ title: undefined, start: undefined, due: undefined, description: undefined },
  ...{ notBefore: undefined, notAfter: undefined, blockedNote: undefined, estimate: undefined, remaining: undefined },
  ...{ criteria: undefined, repo: undefined, components: undefined },
  project: 'A project that keeps its tasks in Vikha, by its id, its name, its code or a former name',
  type: 'The type, by its id or its name (read_statuses_and_types)',
  status: 'The status, by its id or its name (read_statuses_and_types)',
  parent: 'The milestone of a task or the task of a sub-task, by its key; null: none',
  assignee: 'Who does it, by id (read_people); null: nobody',
  owner: 'Who answers for a milestone, by id (read_people)',
  priority:
    'The priority, by its id or its name, one its project works with (read_statuses_and_types says when to choose each); null: the one a new task of the project gets',
  labels: 'All its labels, in place of those it had; null: none',
  blocks: 'Deprecated, gone from 2027-01-17: say links',
  links:
    'Links to make, each of a kind (read_statuses_and_types) between two tasks by their keys, this one «self», and the ids of those to take away (read_task)',
  ai: 'true: done with AI; null: not said',
  agents: 'false: not for coding agents; null: for them too',
});

/** «Book» of «Harbor», which says every field only a task on the level of one has, and a description. */
export const makeFullTask = (): Readonly<Record<string, unknown>> => ({
  ...{ title: 'Book', project: 'Harbor', description: 'Both cards', criteria: ['A card is charged', 'So is a second'] },
  ...{ priority: 'high', labels: ['Launch'], repo: 'acme/harbor', components: ['till'], agents: false },
});

/** What the tool answers, called for whom and why it must say, nothing refused. */
export async function answerOf(call: Calling, name: string, args: object): Promise<unknown> {
  const [isError, answer] = await call(name, { ...makeSigned(name), ...args });
  assert.deepEqual([isError, answer], [false, answer]);
  return answer;
}

/** What the tool that saves answers when it is asked to be short, nothing refused. */
export async function shortOf(call: Calling, name: string, args: object): Promise<unknown> {
  return answerOf(call, name, { ...args, answer: 'short' });
}

/** The task called so as the agent reads it whole. */
export async function wholeTask(call: Calling, task: string): Promise<z.infer<typeof TASK>> {
  return z.object({ task: TASK }).parse(await answerOf(call, 'read_task', { task })).task;
}

/** The client's agent over «Harbor» with a milestone, a task under it and a sub-task under that, all made by it. */
export async function harborAgent(client: DanasClient): Promise<Calling> {
  const call = callerOf(client);
  await answerOf(call, 'create_task', { title: 'Launch', project: 'Harbor', type: 'epic' });
  await answerOf(call, 'create_task', { title: 'Cart', project: 'Harbor', parent: 'HARB-1' });
  await answerOf(call, 'create_task', { title: 'Form', project: 'Harbor', parent: 'HARB-2' });
  return call;
}
