// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** For whom an agent saves a task, and why. */
export const AGREED = { by: 'pm-1', comment: 'agreed' };

/** What the tools say otherwise of who saves: reading saves nothing, and a comment has no reason beside it. */
const SIGNED_OTHERWISE = new Map([
  ['read_task', {}],
  ['read_people', {}],
  ['comment_task', { by: AGREED.by }],
]);

/** What a call of this tool says of who saves, and why. */
export const makeSigned = (tool: string): Readonly<Partial<typeof AGREED>> => SIGNED_OTHERWISE.get(tool) ?? AGREED;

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
  blocks: 'The keys of all the tasks it blocks, in place of those it did',
  ai: 'true: done with AI; null: not said',
  agents: 'false: not for coding agents; null: for them too',
});
