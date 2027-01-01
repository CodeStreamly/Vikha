// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's tools of the tasks kept in Vikha: one read whole, made, changed and commented on, by the use cases, the
 * rights and the history of the page.
 *
 * @remarks
 * An agent says `type` and `status` where the form keeps the ids `kind` and `state`; every other field has the form's
 * name and bounds ({@link SOME}), so a field the form gains is taken here too, and any other field is refused by its
 * name rather than left out unsaid. A change names only the fields it changes and is made over the task as it is held
 * then. A refusal of a field names it in the agent's word.
 *
 * @security every save - its author is the person the client acts for; only the workspace's key names another
 */
import type { GanttItem, TaskDraft, WorkDays } from '@vikha/domain';
import { z } from 'zod';
import { authorOf } from '../application/author.ts';
import { NotFoundError } from '../application/money.ts';
import type { OwnTasksService, TaskAsker } from '../application/ownTasks.ts';
import { OF_TASKS } from '../domain/needs.ts';
import { RefusedError } from '../domain/recording.ts';
import type { Viewer } from '../domain/seen.ts';
import { TaskRefusedError } from '../domain/taskRefusals.ts';
import type { Caller } from './agentAnswers.ts';
import type { Registering } from './agentPlaces.ts';
import { viewerIn } from './agentReach.ts';
import { AGENT, AUTHOR } from './agentRecords.ts';
import { ADDS, READS, tool } from './agentToolSpec.ts';
import { CHANGES, NAMED } from './agentWork.ts';
import type { Services } from './services.ts';
import { CHANGED, COMMENT, SOME } from './taskBodies.ts';

/** The task a tool is about. */
const TASK = z.string().trim().min(1).max(64).describe('The key of the task, one it has or had');

/** The project of a task. */
const PROJECT = z
  .string()
  .min(1)
  .max(200)
  .describe('A project that keeps its tasks in Vikha, by its id, its name, its code or a former name');

/** What an agent is told of a task's priority. */
const RANKED =
  'The priority, by its id or its name, one its project works with (read_statuses_and_types says when to choose each); null: the one a new task of the project gets';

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
  blocks: SOME.shape.blocks.describe('The keys of all the tasks it blocks, in place of those it did'),
  ai: SOME.shape.ai.describe('true: done with AI; null: not said'),
  agents: SOME.shape.agents.describe('false: not for coding agents; null: for them too'),
};

/** Which fields only some tasks keep. */
const KEPT =
  'A milestone alone keeps owner, and never parent or ai; a sub-task alone estimate and remaining, in hours, the ' +
  'estimate fixed once its work starts; a task alone priority, labels, criteria, repo, components and agents; a blocked one blockedNote.';

/** The same of a change, and what the days said of the work are for. */
const KEPT_CHANGED =
  'Vikha counts the days its work began and closed; began and closed say the true ones of work done before it was ' +
  `written here. ${KEPT}`;

/** A task to make. */
const CREATE = z.strictObject({
  ...FORM,
  title: SOME.shape.title.unwrap(),
  project: PROJECT,
  id: z.uuid().exactOptional().describe('An id of this one making, a UUID: asked again with it, the task is made once'),
  ...AUTHOR,
});

/** A task to change. */
const CHANGE = z.strictObject({
  task: TASK,
  ...FORM,
  began: CHANGED.shape.began.describe(
    'The day its work truly began, said of one that has begun; null: the day Vikha counts',
  ),
  closed: CHANGED.shape.closed.describe(
    'The day it was truly finished or cancelled, said of one that is; null: the day Vikha counts',
  ),
  ...AUTHOR,
});

/** A comment to add. */
const SAY = z.strictObject({
  task: TASK,
  text: COMMENT.shape.text,
  to: COMMENT.shape.to.describe(
    'The id of the comment of the task it answers (read_task); with none, or one the task does not have, it starts a thread',
  ),
  by: AUTHOR.by,
});

/** The fields of a task as an agent says them. */
type Said = Omit<Partial<TaskDraft & WorkDays>, 'kind' | 'state'> & {
  readonly type?: string;
  readonly status?: string;
};

/** The same fields by the form's names, the type and the status still in words. */
function formOf({ type, status, ...rest }: Said): Partial<TaskDraft & WorkDays> {
  return {
    ...rest,
    ...(type === undefined ? {} : { kind: type }),
    ...(status === undefined ? {} : { state: status }),
  };
}

/** What an agent calls the fields that the form calls otherwise. */
const CALLED: ReadonlyMap<string, string> = new Map([
  ['kind', 'type'],
  ['state', 'status'],
]);

/** A refusal in the agent's words: which field it is of, and a task it cannot find; any other error as it is. */
function refusedAgain(error: unknown): unknown {
  if (error instanceof NotFoundError) {
    return new RefusedError(`No task or project «${error.message}» among those that may be seen`);
  }
  if (!(error instanceof TaskRefusedError)) return error;
  const { field, message } = error;
  const isPerson = field === 'assignee' || field === 'owner';
  const why = isPerson ? 'Nobody on the plan has this id: read_people gives them' : message;
  return new RefusedError(`${CALLED.get(field) ?? field}: ${why}`);
}

/** The task a use case answers with, its refusals said in the agent's words. */
async function answeredWith(work: Promise<GanttItem>): Promise<{ readonly task: GanttItem }> {
  try {
    return { task: await work };
  } catch (error: unknown) {
    throw refusedAgain(error);
  }
}

/** What a tool that saves is sent, without whom it is by. */
type Unsigned<Input extends z.ZodObject> = Omit<z.infer<Input>, 'by'>;

/** The tasks a save is made through, and who makes it. */
interface Saving {
  readonly tasks: OwnTasksService;
  readonly asker: TaskAsker;
}

/** The tasks as an agent saves them: for the person it acts for, for the workspace's key the one it names. */
async function savingFor(services: Services, caller: Caller, named: string): Promise<Saving> {
  const viewer = await viewerIn(services, caller);
  const by = caller.person === null ? await authorOf(services.workspace, null, named) : viewer.rights.person;
  return { tasks: services.tasks, asker: { viewer, by, agent: AGENT } };
}

/** Change the fields said of the task. */
function change({ tasks, asker }: Saving, sent: Unsigned<typeof CHANGE>): Promise<GanttItem> {
  const { task: called, comment, ...said } = sent;
  if (Object.keys(said).length === 0) throw new RefusedError('Name at least one field to change');
  return tasks.changeSaid(asker, called, { task: formOf(said), comment });
}

/** Keep the comment on the task. */
function say({ tasks, asker }: Saving, { task: called, ...said }: Unsigned<typeof SAY>): Promise<GanttItem> {
  return tasks.comment(asker, called, said);
}

/** Make the task said. */
function create({ tasks, asker }: Saving, sent: Unsigned<typeof CREATE>): Promise<GanttItem> {
  const { comment, id, title, project, ...said } = sent;
  const once = id === undefined ? {} : { id };
  return tasks.addSaid(asker, { task: { ...formOf(said), title, project }, comment, ...once });
}

/** Read the task for the caller. */
function readFor(tasks: OwnTasksService, viewer: Viewer, called: string): Promise<GanttItem> {
  return tasks.read({ viewer }, called);
}

/** The tools of the tasks kept in Vikha. */
export const TASKS: readonly Registering[] = [
  tool({
    ...{ name: 'read_task', title: 'Read one task whole', hints: READS, input: z.object({ task: TASK }) },
    description:
      'One task with all that is kept of it: its description, its acceptance criteria, its comments and its ' +
      'history, who changed what, when and why; began is the day its work began, null while it has not begun, or no ' +
      'day of it is known. A task of a tracker is told as far as Vikha reads it. type and status are the chart’s ' +
      'words; kind and state are the ids of the workspace’s own (read_statuses_and_types).',
    run: async (services, { task }, caller) =>
      answeredWith(readFor(services.tasks, await viewerIn(services, caller), task)),
  }),
  tool({
    ...{ name: 'create_task', title: 'Make a task', hints: ADDS, need: OF_TASKS.added, input: CREATE },
    description:
      'Makes a milestone, a task or a sub-task in a project that keeps its tasks in Vikha, and answers with it and ' +
      'the key it was given. Only title and project are needed. Without type it is a task, or a sub-task when ' +
      'parent is a task; without status it is to be started. A milestone takes the right to change the plan, any ' +
      `other task the right to change tasks. ${KEPT}`,
    run: async (services, { by, ...sent }, caller) => answeredWith(create(await savingFor(services, caller, by), sent)),
  }),
  tool({
    ...{ name: 'change_task', title: 'Change a task', hints: CHANGES, need: OF_TASKS.changed, input: CHANGE },
    description:
      'Changes the fields named of a task kept in Vikha and leaves the others as they are; null empties a field. ' +
      'Each change is a line of its history: from what, to what, by whom, when and why. Nothing is deleted: a task ' +
      'no longer needed goes to a status that means canceled. A milestone sent to another project takes the tasks ' +
      `under it along. A task of a tracker is not changed here. ${KEPT_CHANGED}`,
    run: async (services, { by, ...sent }, caller) => answeredWith(change(await savingFor(services, caller, by), sent)),
  }),
  tool({
    ...{ name: 'comment_task', title: 'Comment on a task', hints: ADDS, need: OF_TASKS.changed, input: SAY },
    description:
      'Adds a comment to a task kept in Vikha, or an answer to one of its comments. A comment is never changed or ' +
      'removed later.',
    run: async (services, { by, ...sent }, caller) => answeredWith(say(await savingFor(services, caller, by), sent)),
  }),
];
