// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the agent's tools of the tasks kept in Vikha take, each field with what an agent is told of it.
 *
 * @remarks
 * An agent says `type` and `status` where the form keeps the ids `kind` and `state`; every other field has the form's
 * name and bounds ({@link SOME}), so a field the form gains is taken here too, and any other field is refused by its
 * name rather than left out unsaid.
 */
import { z } from 'zod';
import { AUTHOR } from './agentRecords.ts';
import { ANSWER, PARTS } from './agentTaskAnswers.ts';
import { NAMED } from './agentWork.ts';
import { BLOCKS, CHANGED, COMMENT, LINKS, SOME } from './taskBodies.ts';

/** The task a tool is about. */
const TASK = z.string().trim().min(1).max(64).describe('The key of the task, one it has or had');

/** The project of a task. */
const PROJECT = z
  .string()
  .min(1)
  .max(200)
  .describe('A project that keeps its tasks in Vikha, by its id, its name, its code or a former name');

/** The day from which the tasks one blocks are said by links alone. */
const BLOCKS_UNTIL = '2027-01-17';

/** What an agent is told of a task's priority. */
const RANKED =
  'The priority, by its id or its name, one its project works with (read_statuses_and_types says when to choose each); null: the one a new task of the project gets';

/** A task to read. */
export const READ = z.object({
  task: TASK,
  parts: z
    .array(z.enum(PARTS))
    .default([])
    .describe(
      'Only these parts beside the task’s own fields, leftOut counting the entries of the others; none named: all',
    ),
});

/** The fields of the form an agent may say, a word told of those whose name does not say it all. */
const FORM = {
  ...SOME.omit({ kind: true, state: true }).shape,
  project: PROJECT.exactOptional(),
  type: NAMED.exactOptional().describe('The type, by its id or its name (read_statuses_and_types)'),
  status: NAMED.exactOptional().describe('The status, by its id or its name (read_statuses_and_types)'),
  parent: SOME.shape.parent.describe('The milestone of a task or the task of a sub-task, by its key; null: none'),
  assignee: SOME.shape.assignee.describe('Who does it, by id (read_people); null: nobody'),
  owner: SOME.shape.owner.describe('Who answers for a milestone, by id (read_people)'),
  priority: SOME.shape.priority.describe(RANKED),
  labels: SOME.shape.labels.describe('All its labels, in place of those it had; null: none'),
  ai: SOME.shape.ai.describe('true: done with AI; null: not said'),
  agents: SOME.shape.agents.describe('false: not for coding agents; null: for them too'),
};

/** What is done with the links of a task, and the way in of before them. */
const LINKED = {
  links: z
    .strictObject({ add: LINKS.shape.add.default([]), remove: LINKS.shape.remove.default([]) })
    .exactOptional()
    .describe(
      'Links to make, each of a kind (read_statuses_and_types) between two tasks by their keys, this one «self», and ' +
        'the ids of those to take away (read_task)',
    ),
  blocks: BLOCKS.exactOptional().describe(`Deprecated, gone from ${BLOCKS_UNTIL}: say links`),
};

/** Which fields only some tasks keep. */
export const KEPT =
  'A milestone alone keeps owner, and never parent or ai; a sub-task alone estimate and remaining, in hours, the ' +
  'estimate fixed once its work starts; a task alone priority, labels, criteria, repo, components and agents; a blocked one blockedNote.';

/** The same of a change, and what the days said of the work are for. */
export const KEPT_CHANGED =
  'Vikha counts the days its work began and closed; began and closed say the true ones of work done before it was ' +
  `written here. ${KEPT}`;

/** A task to make. */
export const CREATE = z.strictObject({
  ...FORM,
  title: SOME.shape.title.unwrap(),
  project: PROJECT,
  ...LINKED,
  id: z.uuid().exactOptional().describe('An id of this one making, a UUID: asked again with it, the task is made once'),
  answer: ANSWER.made,
  ...AUTHOR,
});

/** A task to change. */
export const CHANGE = z.strictObject({
  task: TASK,
  ...FORM,
  began: CHANGED.shape.began.describe(
    'The day its work truly began, said of one that has begun; null: the day Vikha counts',
  ),
  closed: CHANGED.shape.closed.describe(
    'The day it was truly finished or cancelled, said of one that is; null: the day Vikha counts',
  ),
  ...LINKED,
  answer: ANSWER.changed,
  ...AUTHOR,
});

/** A comment to add. */
export const SAY = z.strictObject({
  task: TASK,
  text: COMMENT.shape.text,
  to: COMMENT.shape.to.describe(
    'The id of the comment of the task it answers (read_task); with none, or one the task does not have, it starts a thread',
  ),
  answer: ANSWER.commented,
  by: AUTHOR.by,
});
