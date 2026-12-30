// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Making a task in a project kept in Vikha, and changing one: what is asked is checked against the tasks held at that
 * moment, and what the server alone says of a task (the day it closed, the day its estimate was fixed, who took it off
 * the agents) and the lines of its history are worked out here, never taken from the page.
 *
 * @remarks
 * A change names only the fields it changes, each as it was read. One somebody else changed since is refused, and a
 * change of any other field goes through, so of two people changing two fields both keep theirs; one that already says
 * what is asked is kept with no line, so a change sent again after a lost answer is no conflict. What a person does not
 * see of a task, the keys of those it blocks elsewhere, is neither compared nor lost. A task sent to another project
 * takes every task under it along.
 */
import {
  canonical,
  EMPTY_TASK,
  isEstimateFixed,
  TASK_FIELDS,
  taskKept,
  taskProblems,
  type TaskAdding,
  type TaskChanging,
  type TaskDraft,
  type TaskField,
} from '@vikha/domain';
import { draftShown, standingOf, type OwnTask, type Standing, type TasksHeld, type TasksWritten } from './ownTasks.ts';
import { settled } from './settlingTasks.ts';
import { linesOf } from './taskLines.ts';
import { labelled, refuseMarks } from './taskMarks.ts';
import { allUnder, ownCalled, refusePlace, sightNow, type TaskSight } from './taskPlaces.ts';
import { TaskMovedOnError, TaskRefusedError, TaskUnseenError } from './taskRefusals.ts';
import { refuseNotTheirs, type TaskPlaced } from './taskRights.ts';
import { filled } from './values.ts';
import type { Rights } from './rights.ts';

/** Who saves a task, when, what they see of the plan and what they may change. */
export interface TaskSaver {
  readonly by: string;
  readonly at: string;
  readonly sight: TaskSight;
  readonly rights: Rights;
}

/** A task to check: its form as asked, what it was, the lists' entries it is of, and the fields that change. */
interface Checking {
  readonly draft: TaskDraft;
  readonly standing: Standing;
  readonly asked: ReadonlySet<TaskField>;
  /** The key it has or is to have. */
  readonly key: string;
}

/** Refuses what the form finds wrong by itself, the first field of it. */
function refuseProblems({ draft, standing, key }: Checking): void {
  const problems = taskProblems(draft, standing.type.level, key);
  for (const field of TASK_FIELDS) {
    const wrong = problems[field];
    if (wrong !== undefined) throw new TaskRefusedError(field, wrong);
  }
}

/** Refuses a status tasks of the type do not go through, when either is asked for. */
function refuseStanding({ draft, standing: { type }, asked }: Checking): void {
  if (!asked.has('state') && !asked.has('kind')) return;
  if (type.statuses?.includes(draft.state) === false) throw new TaskRefusedError('state', 'status');
}

/** Refuses a person who is not on the plan, when they are asked for. */
function refusePeople({ draft, asked }: Checking, { people }: TaskSight): void {
  for (const field of ['assignee', 'owner'] as const) {
    const person = draft[field];
    if (asked.has(field) && person !== null && !people.has(person)) throw new TaskRefusedError(field, 'gone');
  }
}

/** Refuses anything wrong with the task as asked. */
function refuseWrong(held: TasksHeld, checking: Checking, sight: TaskSight): void {
  refuseProblems(checking);
  refuseStanding(checking);
  refusePeople(checking, sight);
  refusePlace({ held, sight, asked: checking.asked }, checking.draft, checking.standing.type.level);
}

/** Refuses keys asked to be blocked when the person does not see one of them. */
function refuseUnseen(asked: readonly string[], sight: TaskSight): void {
  const unseen = asked.find((key) => !sight.isSeen(key));
  if (unseen !== undefined) throw new TaskUnseenError(unseen);
}

/** The keys asked to be blocked, with those there already that the person does not see. */
function blocksAsked(asked: readonly string[], had: readonly string[], sight: TaskSight): string[] {
  refuseUnseen(asked, sight);
  return [...asked, ...had.filter((key) => !sight.isSeen(key))];
}

/** What the task's form is saved by the right to; of a project the person does not see, by the right to any. */
function placedFor({ work }: TasksHeld, draft: TaskDraft, sight: TaskSight): TaskPlaced {
  const { project, assignee } = draft;
  const isOver = standingOf(work, draft).type.level === 'over';
  return { isOver, project: sight.isReached(project) ? project : undefined, assignee };
}

/**
 * The task made under this key.
 *
 * @throws TaskRefusedError naming the field at fault; TaskUnseenError for a project or a task the person does not see;
 *   NotTheirsError for one they may not make.
 */
export function madeTask(
  held: TasksHeld,
  { task: asked, comment, key }: TaskAdding & { readonly key: string },
  { by, at, sight: seen, rights }: TaskSaver,
): TasksWritten {
  const sight = sightNow(held, seen);
  const said = labelled(asked, { tasks: held.tasks, sight });
  const draft: TaskDraft = { ...EMPTY_TASK, ...said };
  const standing = standingOf(held.work, draft);
  refuseNotTheirs(rights, 'create', placedFor(held, draft, sight));
  refuseMarks(said, standing.type.level);
  refuseWrong(held, { draft, standing, asked: new Set(TASK_FIELDS), key }, sight);
  refuseUnseen(draft.blocks, sight);
  const made = { by, at, comment: reasonOf(comment) };
  const task = settled(
    { key, formerKeys: [], draft, estimateAt: null, closed: null, agentsBy: null, made },
    standing,
    made,
  );
  return { about: key, tasks: [task], lines: [] };
}

/** What a making keeps, the task told to be made by this agent for its person. */
export function madeBy(written: TasksWritten, agent: string): TasksWritten {
  return { ...written, tasks: written.tasks.map((task) => ({ ...task, made: { ...task.made, agent } })) };
}

/** Why, as it is kept: null when nothing is said. */
function reasonOf(comment: string | null): string | null {
  return filled(comment?.trim());
}

/** Whether something is asked of a field the task has no more, being now of another type or status. */
function isDropped(asked: unknown, kept: unknown): boolean {
  return kept === null && !['null', '""', '[]'].includes(canonical(asked));
}

/** A task as the one asking sees it, and as it would be with what they ask. */
interface Asking {
  readonly shown: TaskDraft;
  readonly kept: TaskDraft;
}

/** Refuses a change of a field that is neither as it was read nor already as it is asked to be. */
function refuseMovedOn(key: string, { shown, kept }: Asking, { was, task }: Pick<TaskChanging, 'was' | 'task'>): void {
  const isOther = TASK_FIELDS.some((field) => {
    const now = canonical(shown[field]);
    const isSo = canonical(kept[field]) === now && !isDropped(task[field], kept[field]);
    return field in was && canonical(was[field]) !== now && !isSo;
  });
  if (isOther) throw new TaskMovedOnError(key);
}

/** The task's form once the change is made to it, as asked. */
function draftAsked(
  { draft }: OwnTask,
  { shown, asked }: { readonly shown: TaskDraft; readonly asked: Partial<TaskDraft> },
  sight: TaskSight,
): TaskDraft {
  const { blocks, remaining } = draft;
  return {
    ...draft,
    ...asked,
    blocks: asked.blocks === undefined ? blocks : blocksAsked(asked.blocks, blocks, sight),
    remaining: asked.remaining === undefined || asked.remaining === shown.remaining ? remaining : asked.remaining,
  };
}

/** Refuses another level for a task with tasks under it, and another estimate once it is fixed. */
function refuseFixed(held: TasksHeld, task: OwnTask, { draft, standing }: Checking): void {
  const was = standingOf(held.work, task.draft);
  const isOtherLevel = was.type.level !== standing.type.level;
  if (isOtherLevel && allUnder(held.tasks, task.key).length > 0) throw new TaskRefusedError('kind', 'level');
  const { estimateAt } = task;
  const isFixed = isEstimateFixed({ estimate: task.draft.estimate, estimateAt, means: was.status.means });
  if (!isOtherLevel && isFixed && draft.estimate !== task.draft.estimate)
    throw new TaskRefusedError('estimate', 'fixed');
}

/**
 * The task with this key, one kept in Vikha that the person may change and comment on.
 *
 * @throws TaskUnseenError when there is none, or they do not see it; TaskRefusedError for one a tracker keeps;
 *   NotTheirsError for one they may not change.
 */
export function taskToSave(
  held: TasksHeld,
  key: string,
  { sight, rights }: Pick<TaskSaver, 'sight' | 'rights'>,
): OwnTask {
  const task = ownCalled(held, key, sight);
  refuseNotTheirs(rights, 'change', placedFor(held, task.draft, sight));
  return task;
}

/** The tasks under one that went to another project, gone there with it. */
function goneAlong(held: TasksHeld, before: OwnTask, after: OwnTask): (readonly [OwnTask, OwnTask])[] {
  const { project } = after.draft;
  if (project === before.draft.project) return [];
  return allUnder(held.tasks, before.key).map((task) => [task, { ...task, draft: { ...task.draft, project } }]);
}

/**
 * The task changed as asked, with every task that goes along; nothing to keep when it says what it said before.
 *
 * @throws TaskMovedOnError when a field sent changed since it was read; TaskRefusedError naming the field at fault;
 *   TaskUnseenError for a project or a task the person does not see; NotTheirsError for one they may not change.
 */
export function changedTask(
  held: TasksHeld,
  { was, task: typed, comment, key }: TaskChanging & { readonly key: string },
  saver: TaskSaver,
): TasksWritten {
  const { by, at, rights } = saver;
  const sight = sightNow(held, saver.sight);
  const task = taskToSave(held, key, { sight, rights });
  const said = labelled(typed, { tasks: held.tasks, sight, task });
  const { type, status } = standingOf(held.work, task.draft);
  const shown = draftShown(task, status);
  const seen = { ...shown, blocks: shown.blocks.filter(sight.isSeen) };
  const kept = taskKept({ ...seen, ...said }, type.level, status.means);
  refuseMovedOn(task.key, { shown: seen, kept }, { was, task: said });
  const draft = draftAsked(task, { shown, asked: said }, sight);
  const asked = new Set(TASK_FIELDS.filter((field) => canonical(draft[field]) !== canonical(task.draft[field])));
  const standing = standingOf(held.work, draft);
  refuseNotTheirs(rights, 'change', placedFor(held, draft, sight));
  refuseMarks(said, standing.type.level);
  const checking = { draft, standing, asked, key: task.key };
  refuseFixed(held, task, checking);
  refuseWrong(held, checking, sight);
  const after = settled({ ...task, draft }, standing, { by, at });
  const changed = [[task, after] as const, ...goneAlong(held, task, after)];
  changed.flat().forEach(({ draft: each }) => {
    refuseNotTheirs(rights, 'change', placedFor(held, each, sight));
  });
  const { work } = held;
  const made = { by, at, comment: reasonOf(comment) };
  const lines = changed.flatMap(([from, to]) => linesOf({ task: from, work }, { task: to, work }, made));
  return { about: task.key, tasks: lines.length === 0 ? [] : changed.map(([, to]) => to), lines };
}
