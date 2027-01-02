// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's tools of the tasks kept in Vikha: one read whole, made, changed and commented on, by the use cases, the
 * rights and the history of the page.
 *
 * @remarks
 * What each takes is `agentTaskBodies.ts`'s, what it answers with `agentTaskAnswers.ts`'s. A change names only the fields
 * it changes and is made over the task as it is held then. A refusal of a field names it in the agent's word. A save that
 * does not say how it is to be answered is answered with the task whole.
 *
 * @security every save - its author is the person the client acts for; only the workspace's key names another
 */
import type { TaskDraft, WorkDays } from '@vikha/domain';
import type { z } from 'zod';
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
import { AGENT } from './agentRecords.ts';
import { ASK_SHORT, changedTold, commentTold, madeTold, readTold, type SaveTold } from './agentTaskAnswers.ts';
import { CHANGE, CREATE, KEPT, KEPT_CHANGED, READ, SAY } from './agentTaskBodies.ts';
import { ADDS, READS, tool } from './agentToolSpec.ts';
import { CHANGES } from './agentWork.ts';
import type { Services } from './services.ts';
import { linksSaid } from './taskBodies.ts';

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

/** What the agent is told of a use case's work, its refusals said in the agent's words. */
async function answeredWith(work: Promise<unknown>): Promise<unknown> {
  try {
    return await work;
  } catch (error: unknown) {
    throw refusedAgain(error);
  }
}

/** What a call of a tool that saves says beside what it saves: whom it is by, and how it is to be answered. */
interface Signed {
  readonly by: string;
  readonly answer: keyof SaveTold;
}

/** What a tool that saves is to save, as it is sent. */
type Unsigned<Input extends z.ZodObject> = Omit<z.infer<Input>, keyof Signed>;

/** The tasks a save is made through, and who makes it. */
interface Saving {
  readonly tasks: OwnTasksService;
  readonly asker: TaskAsker;
}

/** What the caller sees of the plan, and what they see of it, asked again, once it had to be waited for. */
async function readingFor(services: Services, caller: Caller): Promise<Pick<TaskAsker, 'viewer' | 'again'>> {
  const again = async (): Promise<Viewer> => viewerIn(services, await caller.again());
  return { viewer: await viewerIn(services, caller), again };
}

/** The tasks as an agent saves them: for the person it acts for, for the workspace's key the one it names. */
async function savingFor(services: Services, caller: Caller, named: string): Promise<Saving> {
  const reading = await readingFor(services, caller);
  const by = caller.person === null ? await authorOf(services.workspace, null, named) : reading.viewer.rights.person;
  return { tasks: services.tasks, asker: { ...reading, by, heldStill: caller.heldStill, agent: AGENT } };
}

/** How a tool that saves runs: this, for the person the call is by, answered as it asks, its refusals said in the agent's words. */
function saved<Sent extends Signed>(
  save: (saving: Saving, sent: Omit<Sent, keyof Signed>) => Promise<SaveTold>,
): (services: Services, sent: Sent, caller: Caller) => Promise<unknown> {
  return async (services, { by, answer: asked, ...sent }, caller) => {
    const work = save(await savingFor(services, caller, by), sent);
    return answeredWith(work.then((told) => told[asked]));
  };
}

/** Change the fields said of the task, and tell what changed. */
async function change({ tasks, asker }: Saving, sent: Unsigned<typeof CHANGE>): Promise<SaveTold> {
  const { task: called, comment, links, blocks, ...said } = sent;
  const linked = linksSaid(links, blocks && { now: blocks });
  if (Object.keys(said).length === 0 && linked.links === undefined)
    throw new RefusedError('Name at least one field or link to change');
  return changedTold(await tasks.changeSaid(asker, called, { task: formOf(said), comment, ...linked }));
}

/** Keep the comment on the task, and tell which it is. */
async function say({ tasks, asker }: Saving, { task: called, ...said }: Unsigned<typeof SAY>): Promise<SaveTold> {
  return commentTold(await tasks.comment(asker, called, said));
}

/** Make the task said, and tell which it became. */
async function create({ tasks, asker }: Saving, sent: Unsigned<typeof CREATE>): Promise<SaveTold> {
  const { comment, id, title, project, links, blocks, ...said } = sent;
  const beside = { id, ...linksSaid(links, blocks && { now: blocks }) };
  return madeTold(await tasks.addSaid(asker, { task: { ...formOf(said), title, project }, comment, ...beside }));
}

/** Read the task for the caller, whole or the parts of it named. */
async function readFor(services: Services, caller: Caller, { task, parts }: z.infer<typeof READ>): Promise<unknown> {
  return readTold(await services.tasks.read(await readingFor(services, caller), task), parts);
}

/** The tools of the tasks kept in Vikha. */
export const TASKS: readonly Registering[] = [
  tool({
    ...{ name: 'read_task', title: 'Read one task whole', hints: READS, input: READ },
    description:
      'One task with all that is kept of it: its description, its acceptance criteria, its comments and its ' +
      'history, who changed what, when and why; began is the day its work began, null while it has not begun, or no ' +
      'day of it is known. links are its links to other tasks, each in words from its side; holds: it still makes the ' +
      'one that waits wait. A task of a tracker is told as far as Vikha reads it. type and status are the chart’s ' +
      'words; kind and state are the ids of the workspace’s own (read_statuses_and_types).',
    run: async (services, sent, caller) => answeredWith(readFor(services, caller, sent)),
  }),
  tool({
    ...{ name: 'create_task', title: 'Make a task', hints: ADDS, need: OF_TASKS.added, input: CREATE },
    description:
      'Makes a milestone, a task or a sub-task in a project that keeps its tasks in Vikha, and answers with it and ' +
      'the key it was given. Only title and project are needed. Without type it is a task, or a sub-task when ' +
      'parent is a task; without status it is to be started. A milestone takes the right to change the plan, any ' +
      `other task the right to change tasks. ${ASK_SHORT} ${KEPT}`,
    run: saved(create),
  }),
  tool({
    ...{ name: 'change_task', title: 'Change a task', hints: CHANGES, need: OF_TASKS.changed, input: CHANGE },
    description:
      'Changes the fields named of a task kept in Vikha and leaves the others as they are; null empties a field. ' +
      'Each change is a line of its history: from what, to what, by whom, when and why. Nothing is deleted: a task ' +
      'no longer needed goes to a status that means canceled. A milestone sent to another project takes the tasks ' +
      `under it along. A task of a tracker is not changed here. ${ASK_SHORT} ${KEPT_CHANGED}`,
    run: saved(change),
  }),
  tool({
    ...{ name: 'comment_task', title: 'Comment on a task', hints: ADDS, need: OF_TASKS.changed, input: SAY },
    description:
      'Adds a comment to a task kept in Vikha, or an answer to one of its comments. A comment is never changed or ' +
      `removed later. ${ASK_SHORT}`,
    run: saved(say),
  }),
];
